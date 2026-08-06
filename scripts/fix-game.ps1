param()

$file = "Y:\cryptoduels\specs\step-definitions\game-resolution\pong-resolution-game.steps.ts"
$lines = [System.IO.File]::ReadAllLines($file, [System.Text.Encoding]::UTF8)

$keep = @()
$i = 0
while ($i -lt $lines.Count) {
    $idx = $i + 1
    if ($idx -le 42 -or ($idx -ge 44 -and $idx -le 208)) {
        # Header + game creation Givens
        $keep += $lines[$i]
    }
    elseif ($idx -ge 209 -and $idx -le 335) {
        # Whens + "un replay log" Given (lines 210-229) + When (input, tick, disconnect)
        # Whens (input, tick, disconnect - NOT "replay hash" or anti-cheat)
        $keep += $lines[$i]
    }
    elseif ($idx -ge 337 -and $idx -le 338) {
        # Skip anti-cheat When (duplicate input, extreme paddle)
    }
    elseif ($idx -ge 339 -and $idx -le 353) {
        # Skip: "replay hash" When + "Then steps" separator
    }
    elseif ($idx -ge 354 -and $idx -le 355) {
        # Skip empty lines after separator
    }
    elseif ($idx -ge 356 -and $idx -le 529) {
        # Then: end reason, winner, GameEndHandler (NO hash or anti-cheat Thens)
        $keep += $lines[$i]
    }
    elseif ($idx -ge 530 -and $idx -le 637) {
        # Skip: anti-cheat Thens + hash Thens
    }
    elseif ($idx -ge 639 -and $idx -le 657) {
        # Skip: rejection + file end
    }
    $i++
}

[System.IO.File]::WriteAllLines($file, $keep, [System.Text.Encoding]::UTF8)
Write-Host "Done: $($keep.Count) lines"