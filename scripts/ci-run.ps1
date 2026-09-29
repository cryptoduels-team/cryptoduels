<#
.SYNOPSIS
    Session-scoped CI runner controller for GitHub Actions self-hosted runners.

.DESCRIPTION
    Event-driven lifecycle: runners live only while a CI session is active.
    No scheduled task, no polling timer, no console flash on every tick.

    Subcommands:
      start   - Start any configured runner that is not already running.
      stop    - Stop listener and worker processes attributed to the
                configured runner directories. Use -CleanWork to delete _work.
      watch   - Poll until the repository has no fresh queued run and no
                in-progress run, then stop. Runs in foreground of whoever
                launched CI.
      run     - Start, execute the supplied command (e.g. gh workflow run ...),
                watch, then stop. Returns the command's exit code.

.PARAMETER SubCommand
    First positional argument: one of start|stop|watch|run.

.PARAMETER ExtraArgs
    Extra positional arguments (the user command for 'run' subcommand,
    after the -- separator).

.PARAMETER RunnerDirs
    Array of runner installation directories to manage.
    Default: @('C:\actions-runner', 'Y:\actions-runner-2')

.PARAMETER Repo
    Owner/repo slug for the GitHub API.
    Default: cryptoduels-team/cryptoduels

.PARAMETER LogPath
    Path to the log file. Default: $env:LOCALAPPDATA\ci-runner-session\ci-run.log

.PARAMETER FreshnessHours
    Only count queued runs created within this window. Runs older are stale
    and ignored (logged as stale). Default: 24 (hours).

.PARAMETER PollIntervalSeconds
    How often to poll the GitHub API during watch mode. Default: 20.

.PARAMETER DryRun
    Report what would happen without changing anything: no state writes,
    no process starts or stops, no log file created.

.PARAMETER CleanWork
    After stopping a runner, delete _work\* inside the runner directory.
    Off by default (makes subsequent jobs slower).

.PARAMETER MaxWatchMinutes
    Upper bound for watch mode (default 60 minutes). When exceeded the watch
    gives up and stops the runners rather than waiting forever.

.EXAMPLE
    Start only (session started externally):
      ci-run.ps1 start
      ci-run.ps1 watch
      ci-run.ps1 stop

    Full CI session (normal flow):
      ci-run.ps1 run -- gh workflow run ci.yml

    Watch with a bound (60 minutes default):
      ci-run.ps1 watch
      ci-run.ps1 watch -MaxWatchMinutes 30
#>
[CmdletBinding()]
param(
    [string]$SubCommand,
    [string[]]$ExtraArgs,
    [string[]]$RunnerDirs = @('C:\actions-runner'),
    [string]$Repo = 'cryptoduels-team/cryptoduels',
    [string]$LogPath = '',
    [int]$FreshnessHours = 24,
    [int]$PollIntervalSeconds = 20,
    [switch]$DryRun,
    [switch]$CleanWork,
    [int]$MaxWatchMinutes = 60
)

# Resolve log path — use LOCALAPPDATA so the log survives TEMP cleanup
$script:logFile = if ($LogPath) { $LogPath } else { "$env:LOCALAPPDATA\ci-runner-session\ci-run.log" }
$maxLogBytes = 1MB

# Ensure parent directory exists
$logDir = [System.IO.Path]::GetDirectoryName($script:logFile)
if (-not (Test-Path $logDir)) {
    New-Item -Path $logDir -ItemType Directory -Force | Out-Null
}

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
function Log {
    param([string]$Msg)
    $line = "$(Get-Date -Format 'o') $Msg"
    if (-not $DryRun) {
        try {
            Add-Content -Path $script:logFile -Value $line -Encoding UTF8 -ErrorAction Stop
        } catch {
            Write-Warning "Could not write to log file: $($_.Exception.Message)"
        }
    }
    Write-Host $line
}

function RotateLog {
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

function RotateLogIfNeeded {
    try {
        if (Test-Path $script:logFile -ErrorAction Stop) {
            $size = (Get-Item $script:logFile).Length
            if ($size -gt $maxLogBytes) { RotateLog }
        }
    } catch { }
}

# ---------------------------------------------------------------------------
# GitHub API helpers
# ---------------------------------------------------------------------------
function Get-QueuedRuns {
    param([int]$FreshnessHours = 24)
    try {
        $out = gh api "repos/$Repo/actions/runs?status=queued" 2>&1 | Out-String
        if ([string]::IsNullOrWhiteSpace($out)) { return 0, @() }
        $parsed = $out | ConvertFrom-Json
        if ($parsed.PSObject.Properties['workflow_runs'] -and
            $parsed.workflow_runs -is [System.Array]) {
            $parsed = $parsed.workflow_runs
        }
        if ($parsed -isnot [System.Array]) { return 0, @() }

        $freshStart = (Get-Date).AddHours(-$FreshnessHours)
        $freshRuns = @()
        foreach ($run in $parsed) {
            $ca = if ($run.PSObject.Properties['created_at']) {
                [string]$run.created_at
            } else { $null }
            if ([string]::IsNullOrWhiteSpace($ca)) { continue }
            $runTime = $null
            try { $runTime = [datetime]::Parse($ca) } catch { }
            if ($null -eq $runTime) { continue }
            if ($runTime -gt $freshStart) {
                $freshRuns += $run
            } else {
                $ageMin = [math]::Round((New-TimeSpan $runTime (Get-Date)).TotalMinutes, 0)
                $wkName = if ($run.PSObject.Properties['name']) {
                    [string]$run.name
                } else { '(unknown)' }
                Log "STALE queued run ignored: id=$($run.id) age=${ageMin}m workflow='$wkName' created=$ca"
            }
        }
        return $freshRuns.Count, $freshRuns
    } catch {
        Log "ERROR: gh API call failed (queued runs): $($_.Exception.Message)"
        return $null, @()
    }
}

function Get-InProgressRuns {
    param()
    try {
        $out = gh api "repos/$Repo/actions/runs?status=in_progress" 2>&1 | Out-String
        if ([string]::IsNullOrWhiteSpace($out)) { return 0 }
        $parsed = $out | ConvertFrom-Json
        if ($parsed.PSObject.Properties['workflow_runs'] -and
            $parsed.workflow_runs -is [System.Array]) {
            $parsed = $parsed.workflow_runs
        }
        if ($parsed -isnot [System.Array]) { return 0 }
        return $parsed.Count
    } catch {
        Log "ERROR: gh API call failed (in_progress runs): $($_.Exception.Message)"
        return $null
    }
}

# ---------------------------------------------------------------------------
# Runner process attribution and management
# ---------------------------------------------------------------------------
function Get-RunnerPids {
    param([string]$Dir)
    if (-not (Test-Path "$Dir\.runner")) { return @() }
    try {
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
        return $pids
    } catch {
        Log "ERROR: process query failed for $Dir : $($_.Exception.Message)"
        return @()
    }
}

function Get-WorkerPids {
    param([string]$Dir)
    if (-not (Test-Path "$Dir\.runner")) { return @() }
    try {
        $allWorkers = Get-CimInstance Win32_Process -Filter "Name LIKE 'Runner.Worker%'" -ErrorAction Stop
        if (-not $allWorkers) { return @() }
        $pids = @()
        foreach ($proc in $allWorkers) {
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
        return $pids
    } catch {
        Log "ERROR: worker process query failed for $Dir : $($_.Exception.Message)"
        return @()
    }
}

function HasRunnerRunning {
    param([string]$Dir)
    $pids = Get-RunnerPids -Dir $Dir
    return $pids.Count -gt 0
}

function Start-Runner {
    param([string]$Dir)
    $runCmd = Join-Path $Dir 'run.cmd'
    if (-not (Test-Path $runCmd)) { Log "SKIP: $runCmd does not exist"; return }
    if ($DryRun) {
        Log "[DRY-RUN] Would start runner at $Dir (run.cmd)"
        return
    }
    if (HasRunnerRunning -Dir $Dir) {
        Log "RUNNER ALREADY RUNNING at $Dir -- skipping"
        return
    }
    try {
        Start-Process -FilePath $runCmd -WorkingDirectory $Dir -WindowStyle Hidden -ErrorAction Stop
        Log "STARTED runner at $Dir"
    } catch {
        Log "ERROR: failed to start runner at $Dir : $($_.Exception.Message)"
    }
}

function Stop-Runner {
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

function Stop-RunnerForDir {
    param([string]$Dir)
    $pids = Get-RunnerPids -Dir $Dir
    if ($pids.Count -eq 0) {
        Log "WARN: no processes attributed to $Dir -- nothing to stop"
        return
    }
    Stop-Runner -Pids $pids -Dir $Dir -DoCleanWork:$CleanWork

    # Also stop worker processes attributed to this directory so no job process
    # is orphaned when the listener is killed.
    $workerPids = Get-WorkerPids -Dir $Dir
    if ($workerPids.Count -gt 0) {
        Stop-Runner -Pids $workerPids -Dir $Dir -DoCleanWork:$false
    } else {
        Log "INFO: no worker processes attributed to $Dir"
    }
}

function Get-RunnerDirsToStop {
    # Stop has to reach every runner on this machine, not only the ones Start
    # knows about. A runner left out of RunnerDirs is invisible to the old
    # loop, so it keeps running and keeps holding the shared resources -- the
    # WSL distro, the tool binaries -- that it was retired to release. The
    # configured directories and any live runner are both stopped here; the
    # discovery is logged so a retired-but-alive runner is visible, not silent.
    $dirs = [System.Collections.Generic.List[string]]::new()
    foreach ($dir in $RunnerDirs) { $dirs.Add($dir) }
    try {
        $listeners = Get-CimInstance Win32_Process -Filter "Name='Runner.Listener.exe'" -ErrorAction Stop
    } catch {
        Log "ERROR: runner discovery failed : $($_.Exception.Message)"
        # Return nothing, so the caller can tell "there is nothing else to stop"
        # apart from "I could not find out what else to stop". Returning the
        # configured list here made stop report success while a runner outside it
        # might still have been running.
        return $null
    }
    foreach ($proc in $listeners) {
        $exePath = $proc.ExecutablePath -as [string]
        if (-not $exePath) { continue }
        # <root>\bin\Runner.Listener.exe, so the root is two levels up.
        $root = Split-Path (Split-Path $exePath -Parent) -Parent
        if (-not $root) { continue }
        # Only trust a directory that is really a runner installation.
        if (-not (Test-Path (Join-Path $root '.runner'))) { continue }
        if ($dirs -notcontains $root) {
            Log "INFO: a runner is running outside RunnerDirs: $root"
            $dirs.Add($root)
        }
    }
    return $dirs.ToArray()
}

# ---------------------------------------------------------------------------
# Subcommands
# ---------------------------------------------------------------------------
function Cmd-Start {
    RotateLogIfNeeded
    Log "=== start ==="
    foreach ($dir in $RunnerDirs) {
        Start-Runner -Dir $dir
    }
    Log "=== start done ==="
}

function Cmd-Stop {
    param([switch]$Strict)

    RotateLogIfNeeded
    Log "=== stop ==="

    $dirs = Get-RunnerDirsToStop
    if ($null -eq $dirs) {
        # Discovery failed, so this command cannot know whether anything outside
        # RunnerDirs is still running. Stop what it does know about, then say so
        # rather than reporting a clean stop.
        Log "ERROR: could not enumerate every runner; stopping only the configured directories"
        foreach ($dir in $RunnerDirs) {
            Stop-RunnerForDir -Dir $dir
        }
        Log "=== stop INCOMPLETE ==="
        if ($Strict) { exit 1 }
        return
    }

    foreach ($dir in $dirs) {
        Stop-RunnerForDir -Dir $dir
    }
    Log "=== stop done ==="
}

function Cmd-Watch {
    Log "=== watch (freshness=${FreshnessHours}h, poll=${PollIntervalSeconds}s, max=${MaxWatchMinutes}m) ==="
    if ($DryRun) {
        Log "[DRY-RUN] Would poll queue and in-progress runs every ${PollIntervalSeconds}s"
        Log "[DRY-RUN] Watch mode active, would stop runners when queue and in-progress are empty (max ${MaxWatchMinutes} min)"
        return
    }
    $start = Get-Date
    $hasActive = $true
    while ($hasActive) {
        if ((New-TimeSpan $start (Get-Date)).TotalMinutes -gt $MaxWatchMinutes) {
            Log "Watch exceeded ${MaxWatchMinutes} minutes -- giving up, stopping runners"
            break
        }
        $freshCount, $freshRuns = Get-QueuedRuns -FreshnessHours $FreshnessHours
        if ($null -eq $freshCount) {
            Log "API error, retrying in ${PollIntervalSeconds}s..."
            Start-Sleep -Seconds $PollIntervalSeconds
            continue
        }

        $inProgress = Get-InProgressRuns
        if ($null -eq $inProgress) {
            Log "API error for in_progress, retrying in ${PollIntervalSeconds}s..."
            Start-Sleep -Seconds $PollIntervalSeconds
            continue
        }

        $hasQueued = $freshCount -gt 0
        $hasInProgress = $inProgress -gt 0

        if ($hasQueued -or $hasInProgress) {
            Log "Active: queued=$freshCount in_progress=$inProgress -- waiting ${PollIntervalSeconds}s"
        } else {
            Log "Queue and in-progress empty -- stopping runners"
            break
        }

        Start-Sleep -Seconds $PollIntervalSeconds
    }
    Log "=== watch done ==="
}

function Cmd-Run {
    param([string[]]$ScriptArgs)
    $exitCode = 1
    try {
        Log "=== run ==="
        Cmd-Start
        try {
            Log "Executing user command: $ScriptArgs"
            & @ScriptArgs
            $exitCode = $LASTEXITCODE
            Log "User command exited with code $exitCode"
            Cmd-Watch
        } catch {
            Log "ERROR: user command terminated with error: $($_.Exception.Message)"
        } finally {
            Cmd-Stop
        }
    } finally {
        Log "=== run done (exit=$exitCode) ==="
        exit $exitCode
    }
}

# ---------------------------------------------------------------------------
# Dispatcher
# ---------------------------------------------------------------------------
if ([string]::IsNullOrWhiteSpace($SubCommand)) {
    Write-Host "Usage: ci-run.ps1 {start|stop|watch|run} [-- command...]"
    Write-Host ""
    Write-Host "Subcommands:"
    Write-Host "  start            Start all configured runners that are not running"
    Write-Host "  stop [-CleanWork] Stop runners attributed to configured directories"
    Write-Host "  watch            Wait for queue and in-progress to empty, then stop"
    Write-Host "  run -- command   Start, run command, watch, stop (full CI session)"
    Write-Host ""
    Write-Host "Parameters:"
    Write-Host "  -RunnerDirs      Runner directories Start launches (default: C:\actions-runner)"
    Write-Host "                   Stop also stops every runner it can find on this machine,"
    Write-Host "                   including directories left out of -RunnerDirs, and exits"
    Write-Host "                   non-zero when it cannot find out what else is running."
    Write-Host "  -Repo            Owner/repo slug (default: cryptoduels-team/cryptoduels)"
    Write-Host "  -LogPath         Log file path (default: $env:LOCALAPPDATA\ci-runner-session\ci-run.log)"
    Write-Host "  -FreshnessHours  Stale queue window in hours (default: 24)"
    Write-Host "  -PollIntervalSeconds  Watch poll interval in seconds (default: 20)"
    Write-Host "  -MaxWatchMinutes Watch upper bound in minutes (default: 60)"
    Write-Host "  -DryRun          Report only, change nothing"
    Write-Host "  -CleanWork       Delete _work\* after stopping"
    exit 0
}

$cmd = $SubCommand.ToLower()

if ($cmd -eq 'run') {
    $cmdStartIdx = -1
    for ($i = 0; $i -lt $ExtraArgs.Count; $i++) {
        if ($ExtraArgs[$i] -eq '--') {
            $cmdStartIdx = $i + 1
            break
        }
    }
    if ($cmdStartIdx -eq -1) {
        Write-Error "run requires -- followed by the command, e.g. ci-run.ps1 run -- gh workflow run ci.yml"
        exit 1
    }
    $userCmd = $ExtraArgs[$cmdStartIdx..($ExtraArgs.Count - 1)]
    if ($userCmd.Count -eq 0) {
        Write-Error "run requires a command after --"
        exit 1
    }
    Cmd-Run -ScriptArgs $userCmd
} else {
    switch ($cmd) {
        'start' { Cmd-Start }
        'stop' { Cmd-Stop -Strict }
        'watch' { Cmd-Watch }
        default {
            Write-Error "Unknown subcommand: $cmd. Use: start, stop, watch, run"
            exit 1
        }
    }
}