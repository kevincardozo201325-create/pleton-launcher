/* Finds the application id that Windows needs to start Minecraft: Bedrock Edition.
 * It is not fixed: UWP builds register "App" and GDK builds (1.21.120 and later) register "Game".
 * explorer.exe opens the Documents folder when the id does not exist, so never guess it.
 */

/** PowerShell script that prints the ids registered by a package as a JSON array. */
export function applicationIdsScript(packageName: string): string {
  return [
    `$app = Get-AppxPackage -Name '${packageName}' | Select-Object -First 1`,
    '$ids = @()',
    'try { $ids = @((Get-AppxPackageManifest -Package $app -ErrorAction Stop).Package.Applications.Application | ForEach-Object { $_.Id }) } catch { }',
    // The manifest can be unreadable; the Start menu lists the same ids.
    "if ($ids.Count -eq 0) { $prefix = $app.PackageFamilyName + '!'; $ids = @(Get-StartApps | Where-Object { $_.AppID.StartsWith($prefix) } | ForEach-Object { $_.AppID.Substring($prefix.Length) }) }",
    'ConvertTo-Json -Compress -InputObject @($ids)'
  ].join('; ')
}

export function pickApplicationId(output: string): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return null
  }
  const ids = (Array.isArray(parsed) ? parsed : [parsed]).filter(
    (id): id is string => typeof id === 'string' && /^[A-Za-z][A-Za-z0-9.]*$/.test(id)
  )
  return ids.find((id) => id === 'Game') ?? ids.find((id) => id === 'App') ?? ids[0] ?? null
}
