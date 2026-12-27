//! Just enough NBT to read the world name from a level.dat.
use std::io::Read;
use std::path::Path;

struct Cursor<'a> {
    data: &'a [u8],
    at: usize,
}

impl<'a> Cursor<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let out = self.data.get(self.at..self.at.checked_add(n)?)?;
        self.at += n;
        Some(out)
    }
    fn byte(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }
    fn length(&mut self) -> Option<usize> {
        Some(i32::from_be_bytes(self.take(4)?.try_into().ok()?).max(0) as usize)
    }
    fn text(&mut self) -> Option<String> {
        let n = u16::from_be_bytes(self.take(2)?.try_into().ok()?) as usize;
        Some(String::from_utf8_lossy(self.take(n)?).into_owned())
    }
    fn skip(&mut self, kind: u8, depth: u8) -> Option<()> {
        if depth > 24 {
            return None;
        }
        let fixed = match kind {
            0 => 0,
            1 => 1,
            2 => 2,
            3 | 5 => 4,
            4 | 6 => 8,
            7 => self.length()?,
            8 => {
                self.text()?;
                0
            }
            9 => {
                let element = self.byte()?;
                for _ in 0..self.length()? {
                    if element == 0 {
                        break;
                    }
                    self.skip(element, depth + 1)?;
                }
                0
            }
            10 => loop {
                let child = self.byte()?;
                if child == 0 {
                    break 0;
                }
                self.text()?;
                self.skip(child, depth + 1)?;
            },
            11 => self.length()?.checked_mul(4)?,
            12 => self.length()?.checked_mul(8)?,
            _ => return None,
        };
        self.take(fixed)?;
        Some(())
    }
    fn find(&mut self, depth: u8) -> Option<String> {
        loop {
            let kind = self.byte()?;
            if kind == 0 || depth > 8 {
                return None;
            }
            let name = self.text()?;
            if kind == 8 && name == "LevelName" {
                return self.text();
            }
            if kind == 10 && (name == "Data" || name == "Level") {
                if let Some(found) = self.find(depth + 1) {
                    return Some(found);
                }
                continue;
            }
            self.skip(kind, depth + 1)?;
        }
    }
}

pub fn level_name(path: &Path) -> Option<String> {
    let mut data = std::fs::read(path).ok()?;
    if data.starts_with(&[0x1f, 0x8b]) {
        let mut out = Vec::new();
        flate2::read::GzDecoder::new(data.as_slice()).take(32 * 1024 * 1024).read_to_end(&mut out).ok()?;
        data = out;
    }
    let mut cursor = Cursor { data: &data, at: 0 };
    if cursor.byte()? != 10 {
        return None;
    }
    cursor.text()?;
    cursor.find(0).map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}
