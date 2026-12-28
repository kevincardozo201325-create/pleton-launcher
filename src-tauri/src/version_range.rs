//! Whether a mod version falls inside the range another mod declares.
//! A mod that "breaks" Iris `<1.7` is fine next to Iris 1.9, so the range decides.
use std::cmp::Ordering;

use serde_json::Value;

/// `numbers` and the pre-release tag, without build metadata (`+mc1.21`).
fn parse(version: &str) -> Option<(Vec<u64>, Option<&str>)> {
    let version = version.trim().trim_start_matches('v').split('+').next()?;
    let (core, pre) = match version.split_once('-') {
        Some((core, pre)) => (core, Some(pre)),
        None => (version, None),
    };
    let numbers = core.split('.').map(|part| part.parse().ok()).collect::<Option<Vec<u64>>>()?;
    Some((numbers, pre))
}

fn compare(a: &(Vec<u64>, Option<&str>), b: &(Vec<u64>, Option<&str>)) -> Ordering {
    for index in 0..a.0.len().max(b.0.len()) {
        let order = a.0.get(index).unwrap_or(&0).cmp(b.0.get(index).unwrap_or(&0));
        if order != Ordering::Equal {
            return order;
        }
    }
    match (a.1, b.1) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(x), Some(y)) => x.cmp(y),
    }
}

/// One term of a Fabric predicate, such as `>=0.5`, `~1.2` or `1.2.x`.
fn term(version: &str, predicate: &str) -> bool {
    if predicate == "*" {
        return true;
    }
    let operator = [">=", "<=", ">", "<", "=", "~", "^"].into_iter().find(|o| predicate.starts_with(o)).unwrap_or("");
    let wanted = &predicate[operator.len()..];
    let Some(have) = parse(version) else { return false };
    if let Some(prefix) = wanted.strip_suffix(".x").or_else(|| wanted.strip_suffix(".*")) {
        return parse(prefix).is_some_and(|p| have.0.starts_with(&p.0));
    }
    let Some(want) = parse(wanted) else { return version == wanted };
    let order = compare(&have, &want);
    match operator {
        ">=" => order.is_ge(),
        "<=" => order.is_le(),
        ">" => order.is_gt(),
        "<" => order.is_lt(),
        "~" => order.is_ge() && have.0.first() == want.0.first() && have.0.get(1).unwrap_or(&0) == want.0.get(1).unwrap_or(&0),
        "^" => order.is_ge() && have.0.first() == want.0.first(),
        _ => order.is_eq(),
    }
}

/// A Forge (Maven) range list such as `[1.0,2.0)` or `(,1.5],[2.0,)`.
fn maven(version: &str, ranges: &str) -> bool {
    let Some(have) = parse(version) else { return false };
    let mut rest = ranges.trim();
    while let Some(end) = rest.find([']', ')']) {
        let (range, tail) = rest.split_at(end + 1);
        rest = tail.trim_start_matches([',', ' ']);
        let inner = &range[1..range.len() - 1];
        let (low, high) = inner.split_once(',').unwrap_or((inner, inner));
        let above = parse(low).is_none_or(|low| match compare(&have, &low) {
            Ordering::Equal => range.starts_with('['),
            order => order.is_gt(),
        });
        let below = parse(high).is_none_or(|high| match compare(&have, &high) {
            Ordering::Equal => range.ends_with(']'),
            order => order.is_lt(),
        });
        if above && below {
            return true;
        }
    }
    false
}

/// `range` is what the metadata declares: null, a string, a list of alternatives or Quilt's `any`/`all`.
/// An unknown version only matches a range that covers every version.
pub fn matches(version: Option<&str>, range: &Value) -> bool {
    match range {
        Value::Null => true,
        Value::String(text) => {
            let text = text.trim();
            if text.is_empty() || text == "*" {
                return true;
            }
            let Some(version) = version else { return false };
            if text.starts_with(['[', '(']) {
                maven(version, text)
            } else {
                text.split_whitespace().all(|t| term(version, t))
            }
        }
        Value::Array(list) => list.is_empty() || list.iter().any(|r| matches(version, r)),
        Value::Object(map) => {
            if let Some(any) = map.get("any") {
                matches(version, any)
            } else if let Some(all) = map.get("all").and_then(Value::as_array) {
                all.iter().all(|r| matches(version, r))
            } else {
                true
            }
        }
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::matches;
    use serde_json::json;

    fn hit(version: &str, range: &str) -> bool {
        matches(Some(version), &json!(range))
    }

    #[test]
    fn fabric_predicates() {
        assert!(!hit("1.9.2+mc1.21.8", "<1.8.0"));
        assert!(hit("1.7.0+mc1.21", "<1.8.0"));
        assert!(!hit("0.136.0+1.21.8", "<=0.92.0"));
        assert!(hit("0.6.0-beta.1", "<0.6.0"));
        assert!(!hit("0.6.0", "<0.6.0-"));
        assert!(hit("1.2.5", ">=1.2 <1.3"));
        assert!(hit("1.2.5", "1.2.x"));
        assert!(!hit("2.0.0", "~1.2"));
        assert!(hit("5.0", "*"));
    }

    #[test]
    fn forge_ranges_and_alternatives() {
        assert!(hit("1.5", "[1.0,2.0)"));
        assert!(!hit("2.0", "[1.0,2.0)"));
        assert!(hit("3.0", "(,1.0],[2.5,)"));
        assert!(matches(Some("2.0"), &json!(["<1", ">=2"])));
        assert!(matches(None, &json!(null)));
        assert!(!matches(None, &json!("<2")));
    }
}
