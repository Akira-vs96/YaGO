# Run on an acceptance database while application writes are stopped.
[CmdletBinding()]
param([string]$ArchiveDirectory = (Join-Path $PSScriptRoot '../.backups'))
$ErrorActionPreference = 'Stop'
if (-not $env:PGDATABASE) { throw 'Set PGDATABASE and the PostgreSQL connection environment first.' }
$pgBin = if (Get-Command pg_dump -ErrorAction SilentlyContinue) {
    Split-Path (Get-Command pg_dump).Source
} elseif (Test-Path 'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe') {
    'C:/Program Files/PostgreSQL/18/bin'
} else { throw 'Install PostgreSQL client tools and add them to PATH.' }
$sourceDatabase = $env:PGDATABASE
$suffix = (Get-Date -Format 'yyyyMMdd_HHmmss') + '_' + ([guid]::NewGuid().ToString('N').Substring(0,6))
$restoreDatabase = "yago_restore_$suffix"
$null = New-Item -ItemType Directory -Force -Path $ArchiveDirectory
$archive = Join-Path (Resolve-Path $ArchiveDirectory).Path "yago_$suffix.dump"

& "$pgBin/pg_dump.exe" --no-password --format=custom "--file=$archive" "--dbname=$sourceDatabase"
if ($LASTEXITCODE) { throw 'Backup failed; source database was not changed.' }
& "$pgBin/createdb.exe" --no-password --template=template0 $restoreDatabase
if ($LASTEXITCODE) { throw 'Cannot create restoration database; backup is retained.' }
& "$pgBin/pg_restore.exe" --no-password --exit-on-error --single-transaction --no-owner "--dbname=$restoreDatabase" $archive
if ($LASTEXITCODE) { throw 'Restore failed; inspect the retained archive and restoration database.' }

$sql = @'
SET timezone='UTC';
SELECT format(
  'SELECT %L, count(*), md5(coalesce(string_agg(h, '''' ORDER BY h), '''')) FROM (SELECT md5(to_jsonb(t)::text) h FROM %I.%I AS t) AS rows',
  tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
'@
$original = @($sql | & "$pgBin/psql.exe" -XqAt --no-password -v ON_ERROR_STOP=1 "--dbname=$sourceDatabase")
if ($LASTEXITCODE) { throw 'Source fingerprint failed.' }
$restored = @($sql | & "$pgBin/psql.exe" -XqAt --no-password -v ON_ERROR_STOP=1 "--dbname=$restoreDatabase")
if ($LASTEXITCODE) { throw 'Restoration fingerprint failed.' }
if (-not $original.Count -or ($original -join "`n") -cne ($restored -join "`n")) {
    throw 'Source and restored table contents differ. Do not switch the application.'
}
Write-Output "Verified $($original.Count) public tables by row counts and content hashes."
Write-Output "Archive: $archive"
Write-Output "Restored database: $restoreDatabase"
