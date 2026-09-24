<#
.SYNOPSIS
    On-demand CI runner controller for GitHub Actions self-hosted runners.

.DESCRIPTION
    Idempotent controller that starts runners when work is queued and stops them
    when they have been idle. Designed to run via Task Scheduler every 5 minutes.

.PARAMETER RunnerDirs
    Array of runner installation directories to manage.
    Default: @('C:\actions-runner','Y:\actions-runner-2')

.PARAMETER Repo
    Owner/repo slug for the GitHub API.
    Default: cryptoduels-team/cryptoduels

.PARAMETER IdleMinutes
    Minutes of queued=0 before an idle runner is stopped.
    Default: 10

.PARAMETER StatePath
    Directory for the state JSON (last-seen-queue timestamp).
    Default: $env:LOCALAPPDATA\ci-runner-autoscale

.PARAMETER LogPath
    Path to the log file.
    Default: $env:LOCALAPPDATA\ci-runner-autoscale\autoscale.log

.PARAMETER QueueFreshnessHours
    Only count queued runs created within this window. Runs older are stale
    and ignored (logged as stale). Default: 6 hours.

.PARAMETER DryRun
    Report what would happen without changing any state.

.PARAMETER CleanWork
    After stopping an idle runner, delete _work\* inside the runner directory.
    Off by default (makes jobs slower).
#>
param(
    [string[]]$RunnerDirs = @('C:\actions-runner','Y:\actions-runner-2'),
    [string]$Repo = 'cryptoduels-team/cryptoduels',
    [int]$IdleMinutes = 10,
    [int]$QueueFreshnessHours = 6,
    [string]$StatePath = '',
    [string]$LogPath = '',
    [switch]$DryRun,
    [switch]$CleanWork
)

# Resolve LOCALAPPDATA; fallback to a temp path when running under WSL.
$baseAppData = $env:LOCALAPPDATA
if ([string]::IsNullOrWhiteSpace($baseAppData) -or $baseAppData.StartsWith(':')) {
    $baseAppData = "$env:TEMP\ci-runner-autoscale"
}
$script:stateDir = if ($StatePath) { $StatePath } else { "$baseAppData\ci-runner-autoscale" }
$script:logFile  = if ($LogPath)  { $LogPath }  else { "$script:stateDir\autoscale.log" }
$script:stateFile = "$script:stateDir\state.json"
$maxLogBytes = 1MB

function Log {
    param([string]$Msg)
    $line = "$(Get-Date -Format 'o') $Msg"
    try {
        Add-Content -Path $script:logFile -Value $line -Encoding UTF8 -ErrorAction Stop
    } catch { }
    if ($DryRun) {
        Write-Host $line
    }
    try {
        if (Test-Path $script:logFile) {
            $size = (Get-Item $script:logFile).Length
            if ($size -gt $maxLogBytes) {
                $rotated = "$script:logFile.1"
                Remove-Item $rotated -ErrorAction SilentlyContinue
                Rename-Item $script:logFile $rotated -ErrorAction SilentlyContinue
            }
        }
    } catch { }
}

function ReadQueuedRuns {
    param([int]$FreshnessHours = 6)
    try {
        $out   = gh api "repos/$Repo/actions/runs?status=queued" 2>&1 | Out-String
        if ([string]::IsNullOrWhiteSpace($out)) { return 0 }
        $parsed = $out | ConvertFrom-Json
        # The /actions/runs?status=queued endpoint returns:
        # { total_count, workflow_runs: [...] }
        # ConvertFrom-Json returns PSCustomObject, not hashtable.
        if ($parsed.PSObject.Properties['workflow_runs'] -and
            $parsed.workflow_runs -is [System.Array]) {
            $parsed = $parsed.workflow_runs
        }
        if ($parsed -isnot [System.Array]) { return 0 }

        $freshStart = (Get-Date).AddHours(-$FreshnessHours)
        $freshCount = 0
        foreach ($run in $parsed) {
            $ca = if ($run.PSObject.Properties['created_at']) {
                [string]$run.created_at
            } else { $null }
            if ([string]::IsNullOrWhiteSpace($ca)) { continue }
            $runTime = $null
            try { $runTime = [datetime]::Parse($ca) } catch { }
            if ($null -eq $runTime) { continue }
            if ($runTime -gt $freshStart) {
                $freshCount++
            } else {
                $ageMin = [math]::Round((New-TimeSpan $runTime (Get-Date)).TotalMinutes, 0)
                $wkName = if ($run.PSObject.Properties['name']) {
                    [string]$run.name
                } else { '(unknown)' }
                Log "STALE queued run ignored: id=$($run.id) age=${ageMin}m workflow='$wkName' created=$ca"
            }
        }
        return $freshCount
    } catch {
        Log "ERROR: gh API call failed (queued runs): $($_.Exception.Message)"
        return $null
    }
}

function ReadRunners {
    try {
        $out = gh api "repos/$Repo/actions/runners" 2>&1 | Out-String
        if ([string]::IsNullOrWhiteSpace($out)) { return @() }
        $parsed = $out | ConvertFrom-Json
        if ($parsed -is [System.Array]) { return $parsed }
        if ($parsed -and $parsed.PSObject.Properties['runners']) { return $parsed.runners }
        return @()
    } catch {
        Log "ERROR: gh API call failed (runners): $($_.Exception.Message)"
        return $null
    }
}

function Get-RunnerPids {
    <#
    .SYNOPSIS
        Find PIDs of Runner.Listener processes belonging to a runner directory.
    .PARAMETER Dir
        Runner installation directory.
    #>
    param([string]$Dir)
    if (-not (Test-Path "$Dir\.runner")) { return @() }
    try {
        # WQL LIKE matches both 'Runner.Listener' and 'Runner.Listener.exe';
        # Windows ImageName always includes .exe.
        $allListeners = Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Listener%'" -ErrorAction Stop
        if (-not $allListeners) { return @() }
        $pids = @()
        foreach ($proc in $allListeners) {
            $cmdLine = $proc.CommandLine -as [string]
            if ($cmdLine -and ($cmdLine -like "*$Dir*")) {
                $pids += [int]$proc.ProcessId
            } else {
                $exePath = $proc.ExecutablePath -as [string]
                if ($exePath -and ($exePath -like "*$Dir*")) {
                    $pids += [int]$proc.ProcessId
                }
            }
        }
        if ($pids.Count -eq 0) {
            Log "WARN: cannot map any PID to $Dir -- leaving it untouched"
        }
        return $pids
    } catch {
        Log "ERROR: process query failed for $Dir : $($_.Exception.Message)"
        return @()
    }
}

function StartRunner {
    param([string]$Dir)
    $runCmd = Join-Path $Dir 'run.cmd'
    if (-not (Test-Path $runCmd)) { Log "SKIP: $runCmd does not exist"; return }
    if ($DryRun) {
        Log "[DRY-RUN] Would start runner at $Dir (run.cmd)"
        return
    }
    try {
        Start-Process -FilePath $runCmd -WorkingDirectory $Dir -WindowStyle Hidden -ErrorAction Stop
        Log "STARTED runner at $Dir"
    } catch {
        Log "ERROR: failed to start runner at $Dir : $($_.Exception.Message)"
    }
}

function StopRunner {
    param([string[]]$Pids, [string]$Dir, [bool]$DoCleanWork)
    if ($Pids.Count -eq 0) { return }
    if ($DryRun) {
        Log "[DRY-RUN] Would stop Runner.Listener pids=$($Pids -join ',') in $Dir"
        if ($DoCleanWork) {
            $workDir = Join-Path $Dir '_work'
            if (Test-Path $workDir) {
                Log "[DRY-RUN] Would rm -rf $workDir\*"
            }
        }
        return
    }
    try {
        Stop-Process -Id $Pids -Force -ErrorAction Stop
        Log "STOPPED runner pids=$($Pids -join ',') in $Dir"
        if ($DoCleanWork) {
            $workDir = Join-Path $Dir '_work'
            if (Test-Path $workDir) {
                Remove-Item (Join-Path $workDir '*') -Recurse -Force -ErrorAction SilentlyContinue
                Log "CLEANED $workDir\*"
            }
        }
    } catch {
        Log "ERROR: failed to stop runner pids=$($Pids -join ',') in $Dir : $($_.Exception.Message)"
    }
}

function WriteState {
    param([string]$StateDir, [string]$StateFile, [hashtable]$State)
    if (-not (Test-Path $StateDir)) { New-Item -Path $StateDir -ItemType Directory -Force | Out-Null }
    $State | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8
}

function ReadState {
    param([string]$StateFile)
    if (Test-Path $StateFile) {
        try { return Get-Content $StateFile | ConvertFrom-Json } catch { return @{} }
    }
    return @{}
}

function HasConfiguredRunner {
    param([string]$Dir)
    return (Test-Path "$Dir\.runner")
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
try {
    if (-not (Test-Path $script:stateDir)) { New-Item -Path $script:stateDir -ItemType Directory -Force | Out-Null }

    Log "--- autoscale tick ---"

    # 1. Check gh availability and queued work.
    $ghCmd = Get-Command gh -ErrorAction SilentlyContinue
    if (-not $ghCmd) {
        Log "FATAL: gh CLI not found in PATH"
        exit 1
    }

    $queued = ReadQueuedRuns
    if ($null -eq $queued) {
        Log "FATAL: gh API call failed"
        exit 1
    }

    Log "Queued runs: $queued"

    # 2. Get runner process mapping (directory -> pids).
    $pidsByDir = New-Object 'System.Collections.Generic.Dictionary[string,int[]]'
    foreach ($dir in $RunnerDirs) {
        if (HasConfiguredRunner $dir) {
            $pidsByDir.Add($dir, (Get-RunnerPids -Dir $dir))
        }
    }

    # 3. If queued > 0, start any configured runner that is not running.
    if ($queued -gt 0) {
        foreach ($dir in $RunnerDirs) {
            if (-not (HasConfiguredRunner $dir)) { continue }
            if ($pidsByDir[$dir].Count -eq 0) {
                StartRunner -Dir $dir
            }
        }
    }

    # 3.5. Determine busy state from the GitHub API.
    # Any .runners[] entry with busy=true means the platform is working.
    # API failure or zero runners → treat as busy (fail-safe: never stop on unknown state).
    $runners  = ReadRunners
    $apiOk    = $null -ne $runners
    $anyBusy  = -not $apiOk
    if ($apiOk) {
        foreach ($r in $runners) {
            if (-not $r) { continue }
            if ($r.PSObject.Properties['busy'] -and [bool]$r.busy) {
                $anyBusy = $true
                break
            }
        }
    }

    # 4. If no queued runs, decide whether to stop idle runners.
    if ($queued -eq 0) {
        $stateObj = ReadState -StateFile $script:stateFile
        $lastSeen = $null
        if ($stateObj -and $stateObj.PSObject.Properties['lastQueueSeen']) {
            try { $lastSeen = Get-Date $stateObj.lastQueueSeen } catch { }
        }

        $now = Get-Date

        if (-not $anyBusy -and $lastSeen) {
            $idleSpan = ($now - $lastSeen).TotalMinutes
            if ($idleSpan -ge $IdleMinutes) {
                Log "Idle for $([math]::Round($idleSpan, 1)) min (threshold $IdleMinutes)"
                foreach ($dir in $RunnerDirs) {
                    if (-not (HasConfiguredRunner $dir)) { continue }
                    if ($pidsByDir[$dir].Count -gt 0) {
                        StopRunner -Pids $pidsByDir[$dir] -Dir $dir -DoCleanWork:$CleanWork
                    }
                }
            } else {
                Log "Idle $([math]::Round($idleSpan, 1)) min -- below threshold $IdleMinutes min; keeping runners"
            }
        } else {
            if ($anyBusy) {
                Log "At least one runner is busy -- keeping all runners"
            } else {
                Log "No previous queue seen; keeping runners (first idle tick)"
            }
        }
    }

    # 6. Single guarded state write -- refresh lastQueueSeen when work is queued or runners are busy.
    $shouldRefresh = $queued -gt 0 -or $anyBusy
    if ($shouldRefresh) {
        $stateObj = ReadState -StateFile $script:stateFile
        $stateHash = @{}
        $stateObj | Get-Member -MemberType NoteProperty | ForEach-Object {
            $stateHash[$_.Name] = $stateObj.($_.Name)
        }
        $stateHash['lastQueueSeen'] = (Get-Date).ToString('o')
        if ($DryRun) {
            Log "[DRY-RUN] Would write state with lastQueueSeen=$($stateHash['lastQueueSeen']) to $script:stateFile"
        } else {
            WriteState -StateDir $script:stateDir -StateFile $script:stateFile -State $stateHash
        }
    }

    Log "--- tick done ---"
} catch {
    Log "UNEXPECTED ERROR: $($_.Exception.Message)"
    exit 1
}