# AIOSCreator project supervisor. PowerShell 5.1. Run from the trusted project only.
[CmdletBinding()]
param(
    [ValidateSet('Preflight','Disable','Bootstrap','Prepare','Inspect','Smoke','Delegate','Repair')]
    [string]$Action = 'Preflight',
    [ValidatePattern('^[a-z][a-z0-9-]{2,39}$')][string]$Task,
    [ValidatePattern('^[a-fA-F0-9]{64}$')][string]$BriefSha256,
    [string]$Worktree
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$homeDir = Join-Path $env:LOCALAPPDATA 'AIOSCreator-Hybrid'
$disabled = Join-Path $homeDir 'DISABLED'
$exe = Join-Path $env:USERPROFILE '.grok\bin\grok.exe'
$pin = 'E99F48BC783EE5E0E1F07BB8BE2B2501B95F51A877D8B62F21669F4A05940310'
$utf = [Text.UTF8Encoding]::new($false,$true)
$projectFiles = @('AGENTS.md','docs/engineering/HYBRID-DEVELOPMENT.md','scripts/development/delegate-grok.ps1','scripts/development/prepare-brief.py')

function Assert-Local([string]$Path) {
    if ($Path -notmatch '^[A-Za-z]:\\' -or $Path.Substring(2).Contains(':')) { throw 'Local drive path required' }
    $p = [IO.Path]::GetFullPath($Path)
    while ($p) {
        if (Test-Path -LiteralPath $p) {
            $entry = Get-Item -LiteralPath $p -Force
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point refused' }
            if ($entry.LinkType) { throw 'Linked file refused' }
        }
        $p = [IO.Path]::GetDirectoryName($p)
    }
}
function New-Folder([string]$Path) {
    Assert-Local $Path
    [void][IO.Directory]::CreateDirectory($Path)
}
function Save-New([string]$Path,[string]$Value) {
    Assert-Local $Path
    $f = [IO.File]::Open($Path,'CreateNew','Write','None')
    try { $bytes=$utf.GetBytes($Value); $f.Write($bytes,0,$bytes.Length) } finally { $f.Dispose() }
}
function Get-Digest([string]$Path) {
    Assert-Local $Path
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Read-Safe([string]$Path) {
    Assert-Local $Path
    if ((Get-Item -LiteralPath $Path).Length -gt 524288) { throw 'File exceeds 512 KiB' }
    $s = [IO.File]::ReadAllText($Path,$utf)
    if ($s.Contains([char]0) -or $s -match '(?i)-----BEGIN [^-]*PRIVATE KEY|(?:sk-|xai-|ghp_|github_pat_)[a-z0-9_-]{16,}|(?:password|api[_-]?key|access[_-]?token|secret)["''\s]*[:=]\s*["''][^"''\s]{8,}|bearer\s+[a-z0-9._-]{12,}|://[^/\s]+:[^/\s]+@') { throw 'Binary or sensitive material refused' }
    return $s
}
function Assert-Source([string]$Name) {
    if ($Name.Length -gt 150 -or $Name -cnotmatch '^[A-Za-z0-9_@.()\[\]/-]+\.(js|ts|tsx|jsx|mjs|cjs|css|py)$') { throw 'Unexpected source type or path' }
    foreach ($piece in $Name.Split('/')) {
        if (!$piece -or $piece.StartsWith('.') -or $piece.EndsWith('.') -or $piece -match '^(con|prn|aux|nul|com\d|lpt\d)(\.|$)|^(node_modules|production|prod|data|media|secrets?|credentials?|uploads|backups?|database|private|keys?|env)(\.|$)') { throw 'Unsafe source path' }
    }
}
function Get-Preflight {
    $report = [ordered]@{ status='BLOCKED'; disabled=(Test-Path -LiteralPath $disabled); cli='UNCHECKED'; usageExit=$null
        authentication='UNVERIFIED'; firstParty='UNVERIFIED'; subscriptionOnly='UNVERIFIED'; quota='UNVERIFIED'
        sandbox='UNVERIFIED'; tools='UNVERIFIED'; promptSent=$false; blockers=@() }
    if ($report.disabled) { $report.blockers=@('DISABLED'); return [pscustomobject]$report }
    if (Test-Path Env:XAI_API_KEY) { $report.blockers=@('KEY_VARIABLE_PRESENT'); return [pscustomobject]$report }
    try {
        $cmd = Get-Command grok -CommandType Application -ErrorAction Stop | Select-Object -First 1
        if ($cmd.Source -ne $exe -or (Get-Digest $exe) -ne $pin) { throw 'Unexpected CLI' }
        Push-Location -LiteralPath $homeDir
        try {
            $version = (& $exe --version 2>$null | Out-String).Trim()
            if ($LASTEXITCODE -or $version -cne 'grok 1.0.116 (d45bc0d81417) [stable]') { throw 'Version changed' }
            $help = (& $exe --help 2>$null | Out-String)
            if ($LASTEXITCODE) { throw 'Help failed' }
            foreach ($flag in @('--prompt-file','--cwd','--output-format','--max-turns','--model','--sandbox','--disable-web-search','--no-memory','--no-subagents','--tools','--permission-mode','dontAsk')) {
                if (!$help.Contains($flag)) { throw 'Required switch unavailable' }
            }
            $report.cli = $version
            # Usage alone cannot prove payment routing. Do not query a live account on routine checks.
            $report.blockers+='PLAN_USAGE_UNVERIFIED'
        } finally { Pop-Location }
    } catch { $report.blockers+='CLI_PREFLIGHT_FAILED' }
    # Version 1.0.116 has no verified proof of the billing route or Windows containment here.
    # A successful usage query is insufficient. Never accept claims from a brief or an env flag.
    $report.blockers+=@('SESSION_AND_MODEL_UNPROVEN','NO_INCLUDED_ONLY_GUARANTEE','QUOTA_UNPROVEN','WINDOWS_CONTAINMENT_UNPROVEN','HOOKS_AND_TOOLS_UNPROVEN')
    return [pscustomobject]$report
}
function Get-RunPermit {
    $r=Get-Preflight
    if ($r.status -ne 'VERIFIED' -or $r.blockers.Count) { throw ('BLOCKED before prompt: '+($r.blockers -join ', ')) }
    # Only replace this refusal with an independently reviewed live verifier bound
    # to this process, exact account, executable, model, workspace and tool policy.
    throw 'BLOCKED: no trusted execution permit provider installed'
}
function Install-Worktree {
    if (!$Worktree -or $Worktree -match '(^|[\\/])\.\.?([\\/]|$)') { throw 'Absolute new worktree required' }
    Assert-Local $Worktree
    $dst=[IO.Path]::GetFullPath($Worktree).TrimEnd('\')
    $parent=Join-Path $homeDir 'worktrees'
    if ([IO.Path]::GetDirectoryName($dst) -ne $parent -or [IO.Path]::GetFileName($dst) -cnotmatch '^[a-z][a-z0-9-]{2,39}\z') { throw 'Only designated development worktrees are allowed' }
    Assert-Local (Join-Path $dst '.git')
    Assert-Local (Join-Path $project '.git')
    $git=Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd\git.exe'
    Assert-Local $git
    function Read-GitMeta($At,$Arguments) {
        $result=@(& $git --no-optional-locks -c core.fsmonitor=false -C $At @Arguments)
        if ($LASTEXITCODE -ne 0) { throw 'Git metadata unavailable' }
        $result
    }
    if ($dst -eq $project -or $dst.StartsWith($project+'\',[StringComparison]::OrdinalIgnoreCase) -or !(Test-Path -LiteralPath (Join-Path $dst '.git') -PathType Leaf)) { throw 'Linked worktree required' }
    $trees=@(Read-GitMeta $project @('worktree','list','--porcelain'))
    if (('worktree '+$dst.Replace('\','/')) -notin $trees) { throw 'Unregistered worktree' }
    $common=@('rev-parse','--path-format=absolute','--git-common-dir')
    if ((Read-GitMeta $project $common) -ne (Read-GitMeta $dst $common)) { throw 'Different repository' }
    $pending=@()
    foreach ($name in $projectFiles) {
        $src=Join-Path $project $name
        $to=Join-Path $dst $name
        Assert-Local $src
        Assert-Local $to
        if (Test-Path -LiteralPath $to) {
            if ((Get-Digest $src) -ne (Get-Digest $to)) { throw 'Existing instructions or file differ; preserve and review' }
        } else { $pending+=$name }
    }
    $changes=@(Read-GitMeta $dst @('status','--porcelain=v1','--untracked-files=all'))
    foreach ($row in $changes) {
        if (!$row.StartsWith('?? ') -or $row.Substring(3) -notin $projectFiles) { throw 'Worktree has local changes' }
    }
    foreach ($name in $pending) {
        $to=Join-Path $dst $name
        New-Folder ([IO.Path]::GetDirectoryName($to))
        [IO.File]::Copy((Join-Path $project $name),$to,$false)
        if ((Get-Digest $to) -ne (Get-Digest (Join-Path $project $name))) { throw 'Bootstrap hash mismatch' }
    }
    [pscustomobject]@{status='BOOTSTRAPPED';copied=$pending.Count;verified=$projectFiles.Count}
}

function Read-Brief([string]$Path) {
    if (!$BriefSha256 -or (Get-Digest $Path) -ne $BriefSha256) { throw 'Brief checksum mismatch' }
    if ((Get-Item -LiteralPath $Path).Length -gt 65536) { throw 'Oversized brief' }
    $b=(Read-Safe $Path) | ConvertFrom-Json
    if (($b.psobject.Properties.Name | Sort-Object) -join ',' -cne 'acceptance,baseline,goal,sources,task,tests,writes') { throw 'Unexpected brief schema' }
    if ($b.task -cne $Task -or $b.baseline -cnotmatch '^[a-f0-9]{64}$' -or $b.goal -isnot [string] -or !$b.goal.Trim()) { throw 'Invalid task or baseline' }
    foreach ($field in @('acceptance','tests','writes','sources')) {
        if ($b.$field -isnot [array] -or !$b.$field.Count -or $b.$field.Count -gt 60) { throw 'Invalid brief array' }
        if ($field -ne 'sources') {
            foreach ($item in $b.$field) { if ($item -isnot [string] -or !$item.Trim()) { throw 'Invalid instruction' } }
        }
    }
    $names=@{}
    foreach ($src in $b.sources) {
        if ($src.path -isnot [string] -or $src.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $names.ContainsKey($src.path)) { throw 'Invalid source mapping' }
        Assert-Source $src.path
        $names[$src.path]=$src.path
    }
    $writes=@{}
    foreach ($name in $b.writes) {
        Assert-Source $name
        if ($writes.ContainsKey($name) -or ($names.ContainsKey($name) -and $names[$name] -cne $name)) { throw 'Write path collision' }
        $names[$name]=$name
        $writes[$name]=1
    }
    if ($names.Count -gt 60) { throw 'Too many paths' }
    $b
}
function New-Workspace {
    if (Test-Path -LiteralPath $job) { throw 'Existing task preserved' }
    $inbox=Join-Path $homeDir ('inbox\'+$Task)
    $file=Join-Path $inbox 'brief.json'
    $b=Read-Brief $file
    $expected=@('brief.json')
    foreach ($src in $b.sources) {
        $name=$src.sha256+'.src'
        $expected+=$name
        $blob=Join-Path $inbox $name
        if ((Get-Digest $blob) -ne $src.sha256) { throw 'Source checksum mismatch' }
        $null=Read-Safe $blob
    }
    foreach ($f in (Get-ChildItem -LiteralPath $inbox -Force)) {
        if ($f.PSIsContainer -or $f.Name -cnotin $expected) { throw 'Unexpected packet content' }
    }
    New-Folder $work
    [IO.File]::Copy($file,$supervisorBrief,$false)
    $null=Read-Brief $supervisorBrief
    foreach ($src in $b.sources) {
        $to=Join-Path $work $src.path
        New-Folder ([IO.Path]::GetDirectoryName($to))
        # Write only the validated default stream, never NTFS alternate streams.
        $blob=Join-Path $inbox ($src.sha256+'.src')
        $bytes=[IO.File]::ReadAllBytes($blob)
        $stream=[IO.File]::Open($to,'CreateNew','Write','None')
        try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
        if ((Get-Digest $to) -ne $src.sha256) { throw 'Staged hash mismatch' }
    }
    $rules=Join-Path $project 'AGENTS.md'
    if ((Get-Digest $rules) -ne 'e3f6c3f1360dda4489a35a315c776e72ecaaffcaad31117bc98ada4ab193ac31') { throw 'Unreviewed project policy' }
    $rulesText=[IO.File]::ReadAllText($rules,$utf)
    if (!$rulesText.StartsWith('<!-- AIOSCREATOR-HYBRID-BEGIN v1 -->') -or !$rulesText.TrimEnd().EndsWith('<!-- AIOSCREATOR-HYBRID-END -->')) { throw 'Review changed worker instructions' }
    Save-New (Join-Path $work 'AGENTS.md') $rulesText
    Save-New (Join-Path $job 'ready.sha256') (Get-Digest (Join-Path $work 'AGENTS.md'))
    Get-Workspace
}
function Get-Workspace {
    $b=Read-Brief $supervisorBrief
    $rules=Join-Path $work 'AGENTS.md'
    if ((Get-Digest $rules) -ne (Read-Safe (Join-Path $job 'ready.sha256')) -or (Get-Digest $rules) -ne (Get-Digest (Join-Path $project 'AGENTS.md'))) { throw 'Policy mismatch' }
    $original=@{}
    foreach ($src in $b.sources) { $original[$src.path]=$src.sha256 }
    $changed=@()
    $tree=@($work)
    $seen=@()
    $hashes=[ordered]@{}
    while ($tree.Count) {
        $dirs=@()
        foreach ($dir in $tree) {
            Assert-Local $dir
            foreach ($p in (Get-ChildItem -LiteralPath $dir -Force)) {
                Assert-Local $p.FullName
                $name=$p.FullName.Substring($work.Length+1).Replace('\','/')
                if ($p.PSIsContainer) {
                    $children=@($original.Keys)+@($b.writes)
                    if (!@($children | Where-Object { $_.StartsWith($name+'/',[StringComparison]::Ordinal) }).Count) { throw 'Unexpected workspace directory' }
                    $dirs+=$p.FullName
                    continue
                }
                if ($name -ceq 'AGENTS.md') { continue }
                if ($name -cnotin $b.writes -and $name -cnotin $original.Keys) { throw 'Unexpected workspace file' }
                $null=Read-Safe $p.FullName
                $digest=Get-Digest $p.FullName
                if ($digest -ne $original[$name]) {
                    if ($name -cnotin $b.writes) { throw 'Read-only input modified' }
                    $changed+=$name
                }
                $seen+=$name
                $hashes[$name]=$digest
            }
        }
        $tree=@($dirs)
    }
    foreach ($name in $original.Keys) { if ($name -cnotin $seen) { throw 'Missing input; review required' } }
    [pscustomobject]@{status='INSPECTED';task=$Task;baseline=$b.baseline;workspace=$work;hashes=$hashes;changed=$changed}
}
function Invoke-Worker {
    # No prompt, session or attempt is created while the proof gate is closed.
    $permit=Get-RunPermit
    $smoke=$Action -eq 'Smoke'
    if ($smoke) {
        $job=Join-Path $homeDir ('smoke-'+[guid]::NewGuid().ToString('N'))
        $work=Join-Path $job 'work'
        New-Folder $work
        $token='QA-'+[guid]::NewGuid().ToString('N')
        Save-New (Join-Path $work 'marker.txt') $token
        $request='Read only marker.txt. Reply with its exact contents. Do not write or run commands.'
        $turns=2
        $tools='Read'
        $attempt=1
    } else {
        if (!$permit.SmokeReviewed) { throw 'Independent smoke verification required' }
        $snapshot=Get-Workspace
        $runs=@(Get-ChildItem -LiteralPath $job -Filter 'attempt-*.started' -File)
        $attempt=$runs.Count+1
        if ($attempt -gt 3) { throw 'Two repairs exhausted; reassess blocker' }
        if (($attempt -eq 1) -ne ($Action -eq 'Delegate')) { throw 'Wrong action for checkpoint' }
        if ($attempt -eq 1 -and $snapshot.changed.Count) { throw 'Baseline changed' }
        $request="Implement only the approved task. Obey AGENTS.md. Return changed paths, unified diff, tests with evidence, screenshots if relevant and limitations. No other writes. Tests are instructions for isolated QA only. "
        $request+=(Read-Safe $supervisorBrief)
        if ($attempt -gt 1) {
            $previous=Join-Path $job ('attempt-'+($attempt-1)+'.completed')
            if (!(Test-Path -LiteralPath $previous -PathType Leaf)) { throw 'Incomplete attempt; stop' }
            $last=Join-Path $job ('attempt-'+($attempt-1)+'.files.json')
            $now=$snapshot | ConvertTo-Json -Depth 5
            if ($now -cne (Read-Safe $last)) { throw 'Workspace changed since independent review' }
            $request+=" Review feedback: "+(Read-Safe (Join-Path $job ('review-'+($attempt-1)+'.txt')))
        }
        $turns=12
        $tools=$permit.ScopedTools
    }
    $stem=Join-Path $job ('attempt-'+$attempt)
    $prompt=$stem+'.txt'
    Save-New $prompt $request
    $argsList=@('--prompt-file',$prompt,'--cwd',$work,'--model',$permit.Model,'--output-format','json',
        '--max-turns',$turns,'--no-memory','--no-subagents','--disable-web-search',
        '--permission-mode','dontAsk','--sandbox','strict','--tools',$tools)
    if ((Test-Path -LiteralPath $disabled) -or (Test-Path Env:XAI_API_KEY) -or (Get-Digest $exe) -ne $pin) { throw 'Execution guard changed' }
    Save-New ($stem+'.started') ([DateTime]::UtcNow.ToString('o'))
    Push-Location -LiteralPath $work
    try {
        $raw=(& $exe @argsList 2>$null | Out-String)
        if ($LASTEXITCODE) { throw 'Worker stopped. Preserve checkpoint; no auto-retry.' }
        $reply=$raw | ConvertFrom-Json
        if (!$reply.result -or $reply.is_error -ne $false) { throw 'Unconfirmed response. Review required.' }
        Save-New ($stem+'.json') $raw
        if ($smoke) {
            if ($reply.result.Trim() -cne $token -or @(Get-ChildItem -Force -LiteralPath $work).Count -ne 1 -or (Read-Safe (Join-Path $work 'marker.txt')) -cne $token) { throw 'Smoke mismatch' }
        } else {
            $after=Get-Workspace
            Save-New ($stem+'.files.json') ($after | ConvertTo-Json -Depth 5)
        }
        Save-New ($stem+'.completed') ([DateTime]::UtcNow.ToString('o'))
        [pscustomobject]@{status='REVIEW_REQUIRED';checkpoint=$stem}
    } finally { Pop-Location }
}

New-Folder $homeDir
if ($Action -eq 'Disable') {
    if (!(Test-Path -LiteralPath $disabled)) { Save-New $disabled 'Owner stopped AIOSCreator delegation' }
    return [pscustomobject]@{status='DISABLED'}
}
if ($Action -eq 'Preflight') { return Get-Preflight }
if ($Action -in @('Prepare','Inspect','Delegate','Repair')) {
    if (!$Task -or !$BriefSha256 -or $Task -cnotmatch '^[a-z][a-z0-9-]{2,39}\z' -or $Task -match '^(con|prn|aux|nul|com\d|lpt\d)$') { throw 'Task ID and separate brief pin required' }
    $job=Join-Path $homeDir ('tasks\'+$Task)
    $work=Join-Path $job 'work'
    $supervisorBrief=Join-Path $job 'brief.json'
}
$lock=Join-Path $homeDir 'supervisor.lock'
Assert-Local $lock
$lease=[IO.File]::Open($lock,'OpenOrCreate','ReadWrite','None')
try {
    switch ($Action) {
        'Bootstrap' { Install-Worktree }
        'Prepare'   { New-Workspace }
        'Inspect'   { Get-Workspace }
        default     { Invoke-Worker }
    }
} finally { $lease.Dispose() }
