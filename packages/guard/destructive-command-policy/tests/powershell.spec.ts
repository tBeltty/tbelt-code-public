/** Approval of PowerShell text: the closed list, the syntax it is read with, and rule matching segments. */

import { describe, expect, it } from 'vitest'
import { classifyShellCommand, isDestructiveCommand, powerShellSegments } from '@deepseek-ai/dsh-destructive-command-policy'
import { CARRIERS, NATIVE, POWERSHELL } from './fixtures/destructive-commands.ts'
import { LISTED, LISTED_ONLY_FOR_POWERSHELL } from './fixtures/powershell-listed.ts'

const unrecognized = (shell: string, command: string): boolean => classifyShellCommand(shell, command).unrecognized === true

const asks = (command: string): boolean => classifyShellCommand('pwsh', command).destructive

describe('PowerShell commands on the closed list', () => {
  it.each(LISTED)('runs %j', (command) => {
    expect(classifyShellCommand('pwsh', command)).toEqual({ destructive: false })
  })

  it.each(LISTED_ONLY_FOR_POWERSHELL)('asks for %j with the reason of the POSIX rules', (command) => {
    const { reason, unrecognized: mark } = classifyShellCommand('pwsh', command)
    expect(mark).toBeUndefined()
    expect(reason).toContain(classifyShellCommand('bash', command).reason)
    expect(reason?.endsWith(command)).toBe(true)
    expect(reason).toMatch(/could not be parsed as shell syntax|command name \(.*\) is computed/)
  })
})

describe('PowerShell commands that need approval', () => {
  it.each([
    ['named commands and aliases', [
      'Remove-Item x', 'ri -r -fo x', 'DEL x', 'rm x', 'Set-Content a b', 'iex "x"', 'Start-Process x', 'unknown-tool',
      'Microsoft.PowerShell.Management\\Remove-Item x', '.\\build.ps1', 'Set-Alias ls ri', '& ri x', '& "ri" x',
      '& "C:\\tools\\git.exe" status', '& "C:\\tools\\Get-Item" x', 'cmd /c C:\\tools\\git.exe status',
    ]],
    ['chains, pipelines and line ends', [
      'ls; ri x', 'ls && ri x', 'ls && ls && ri x', 'ls || ri x', 'ls | ri', 'ls\nri x', 'ls |\nri x', '# note\nri x',
    ]],
    ['nested commands', [
      '(ri x)', '$(ri x)', '@(ri x)', '!(ri x)', '-not (ri x)', 'ls (ri x)', 'ls $(ri x)', 'ls a,(ri x)', 'ls | % { ri $_ }',
      '1 | % { ri x }', 'ls | ? { ri x }', 'sort { ri x }', '$a = ri x', '$a = $b = ri x', '[Console]::Write((ri x))',
    ]],
    ['redirections', ['echo x > a.txt', 'ls>a.txt', 'ls >> a.txt', 'ls 2> a.txt', 'ls *> a.txt', '"x" > a.txt']],
    ['names and members known only at runtime', [
      '& $cmd', '& "r$i" x', 'ls | % Delete', 'ls | %', 'ls | % { $_.Delete() }', '$f.Delete()', '$x.Delete ()', '$x[$i]', '$x::Run',
      '[IO.File]::Delete("x")', '[Console]::Write("a", "b")', 'ls @p', '"$(ri x)"', '"${x}"',
    ]],
    ['syntax outside the supported subset', [
      '. .\\a.ps1', 'ls --% x', 'ls & ri x', 'ls &', 'ls &&& ri', 'foreach ($f in ls) { ri $f }', 'if (1) { ri x }',
      'function ls { ri x }', 'try { ls } catch { ri x }', 'r`i x', 'ls }', 'ls )', 'ls {', '(ls', '\'abc', '"abc`', 'ls < a',
      '@{ a = 1 }', '@\'\nx\n\'@', '<# #> ri x', 'ls\u00A0; ri x', '\u2018a\u2019; ri x', 'Remove-Item \u2013Recurse x', '1 +', '1 1',
      'ls "a"b', 'ls a"b"(ri x)', '& "git"x',
    ]],
    ['shell state that changes later commands', ['$env:PATH = "x"; git status', '$PSDefaultParameterValues = 1', '$x.y = 1']],
    ['items other than a plain new file or folder', [
      'New-Item -ItemType SymbolicLink -Path x', 'New-Item Env:X', 'New-Item x -Force', 'New-Item $x', 'mkdir { x }',
    ]],
    ['program arguments off the list', [
      'git push --force', 'git push -f', 'git push origin +main', 'git push origin :main', 'git -c alias.x=1 x', 'git clean -fdx', 'git',
      'git reset --hard', 'git branch -D x', 'git add $x', 'git status; format c:', 'npm exec x', 'npx x', 'pnpm dlx x', 'node -e 1', 'node',
      'node -', '"x" | node a.js', 'python -c 1', 'python -Bc 1', 'cargo install x', 'go clean', 'rg --pre x y', 'hostname x', 'npm { x }',
    ]],
  ])('%s', (_group, commands) => {
    expect(commands.filter(command => !asks(command))).toEqual([])
  })

  it('names the effect of a known command and says when the text cannot be checked', () => {
    expect(classifyShellCommand('pwsh', 'ls; ri x').reason).toBe('ri deletes files or folders')
    expect(classifyShellCommand('pwsh', 'echo x > a').reason).toBe('a redirection writes to a file: echo x > a')
    expect(classifyShellCommand('pwsh', 'npx x').reason).toBe('npx is not on the list of commands that run without approval: npx x')
    expect(classifyShellCommand('pwsh', 'if (1) {').reason).toContain('cannot be checked before it runs: if (1) {')
  })

  it('gives the same reason only to calls of one program or cmdlet with a plain name', () => {
    const reason = (command: string): string | undefined => classifyShellCommand('pwsh', command).reason
    expect(reason('docker ps')).toBe(reason('docker build .'))
    expect(reason('ri a')).toBe(reason('ls; ri b'))
    const other = [
      ['docker ps', 'docker ps; npx x'], ['docker ps', 'docker exec a sh -c "rm -rf b"'], ['ri a', 'ri -r a'], ['echo a > b', 'echo a > c'],
      ['if (1) { ls }', 'if (1) { ri a }'], ['git checkout a', 'git clean -fd'], ['start notepad', 'start calc'], ['ls | % Name', 'ls | % Delete'],
      ['New-Item a -Force', 'New-Item b -Force'], ['wsl ls', 'wsl make'], ['pwsh -File a.ps1', 'pwsh -File b.ps1'], ['cmd /c git checkout a', 'cmd /c git clean -fd'],
    ]
    expect(other.filter(([first, second]) => reason(first as string) === reason(second as string))).toEqual([])
    const wrapping = [
      'ssh h ls', 'docker exec a ls', 'docker compose exec a ls', 'docker run a ls', 'kubectl exec a -- ls', 'npx a', 'eval ls', 'trap ls EXIT', 'su -c ls', 'watch ls', 'bash a.sh', 'mksh a.sh', 'a sudo ls', 'sudo ls',
    ]
    expect(wrapping.filter(command => reason(command)?.endsWith(`: ${command}`) !== true)).toEqual([])
  })

  it('decides a shell that is not on the list by the list, whatever its command is', () => {
    const calls = ['ash -c \'cat .env\'', 'mksh -c \'ls\'', 'rbash -c \'ls\'', 'fish -c \'ls\'']
    expect(calls.filter(command => !asks(command))).toEqual([])
    expect(calls.filter(command => !isDestructiveCommand(`pwsh -Command "${command}"`).destructive)).toEqual([])
    const refused = ['mksh -ec "Remove-Item a -Recurse"', 'ash -c \'rm -r x\'', 'rbash -c "rm -rf x"', 'ash -c "git push --force"']
    expect(refused.map(command => classifyShellCommand('pwsh', command)).filter(({ destructive, unrecognized }) => !destructive || unrecognized === true)).toEqual([])
    expect(isDestructiveCommand('pwsh -Command "ash -c \'rm -r x\'"').unrecognized).toBeUndefined()
  })
})

describe('commands that start another shell', () => {
  it('asks when the nested command needs approval or cannot be read', () => {
    const commands = [
      'powershell -Command \'ri x\'', 'powershell -EncodedCommand AAAA', 'powershell -enc AAAA', 'powershell ri x', 'powershell',
      'pwsh -File a.ps1', 'pwsh -Command -', 'pwsh -Command \'echo "x"\'', 'pwsh -ExecutionPolicy Bypass -c \'ri x\'', 'C:\\Windows\\powershell.exe -c \'ri x\'',
      'cmd /c rd /s /q x', 'cmd /c "dir & rd x"', 'cmd /k dir', 'cmd', 'cmd /c', 'cmd x /c dir', 'cmd /c sort a /o b',
      'bash -c \'rm -rf x\'', 'bash a.sh', 'bash a.sh -c ls', 'bash', 'bash -c', 'bash --rcfile x -c ls', 'wsl ls', 'bash -c $x',
    ]
    expect(commands.filter(command => !asks(command))).toEqual([])
  })

  it('classifies a shell started from bash by the command it is given', () => {
    const refused = [
      'powershell -Command "Remove-Item -Recurse x"', 'powershell.exe -EncodedCommand AAAA', 'powershell -c "$X"', 'cmd.exe /c "rd /s /q x"',
      '/mnt/c/Windows/System32/cmd.exe /c "del x"', 'bash -c "rm -rf x"', 'sh -ec "ls; rm -rf x"', 'bash -o pipefail -c "rm -rf x"',
      'bash -c "$X"', 'wscript a.js', 'ls && /bin/sh -c "git reset --hard"',
    ]
    expect(refused.filter(command => !isDestructiveCommand(command).destructive)).toEqual([])
    const allowed = [
      'bash -c "ls | wc -l"', 'bash --norc -c "ls"', 'bash -c \'echo "$1"\' _ a', 'bash run.sh', 'bash -x run.sh', 'bash -s',
      'powershell -NoProfile -Command "Get-ChildItem"', 'cmd.exe /c dir',
    ]
    expect(allowed.filter(command => isDestructiveCommand(command).destructive)).toEqual([])
  })

  it('asks for a shell it has no classifier for', () => {
    expect(classifyShellCommand('fish', 'ls')).toEqual({ destructive: true, reason: 'commands for fish cannot be checked before they run' })
  })
})

describe('commands that are only unknown', () => {
  it('marks a command without a known destructive one', () => {
    const commands = [
      'docker ps', 'docker run --rm -it x', 'docker compose up -d', 'docker rm -f x', 'npx vite', 'Copy-Item a b -Recurse', 'Set-Content a b', '.\\build.ps1',
      'pwsh -File build.ps1', 'pwsh -ExecutionPolicy Bypass -File build.ps1', 'Remove-Item a.txt -Force', 'echo a > b.txt',
      'git checkout main', 'git rm -r --cached a', 'git push origin +main', 'cmd /c make', 'wsl make', 'Format-Unknown a',
      'scripts\\build.ps1 -Release', 'C:\\tools\\a.exe x', '../a.cmd; ls', '/usr/local/bin/tool x',
      'pwsh --version', 'powershell .\\build.ps1 -Release', 'pwsh -NoProfile -File build.ps1 "a b"', 'start notepad', 'start -Wait -FilePath notepad a.txt',
      'start pwsh "-NoProfile -File a.ps1"', 'icm -FilePath a.ps1',
    ]
    expect(commands.filter(command => !unrecognized('pwsh', command))).toEqual([])
    expect(['powershell -File a.ps1', 'cmd.exe /c make', 'sudo --unknown ls', 'bash --rcfile a -c ls'].filter(command => !unrecognized('bash', command)))
      .toEqual([])
  })

  it('marks an unknown command that PowerShell receives from another shell', () => {
    const commands = [
      '& .\\.venv\\Scripts\\Activate.ps1', 'if (Test-Path a) { ls }', 'icm -ComputerName a { ls }', 'ls | % -Parallel { docker ps } -ThrottleLimit 4',
    ]
    expect(commands.filter(command => !unrecognized('bash', `pwsh -Command "${command}"`))).toEqual([])
    expect(commands.filter(command => !asks(command) || unrecognized('pwsh', command))).toEqual([])
  })

  it('does not mark a destructive command, an encoded one, or a deletion of unseen items', () => {
    const recognized = [
      'Remove-Item -Recurse -Force a', 'ls; ri -r a', 'rm -rf a', 'ri *.log', 'ls -r | ri', 'ls | % { ri $_ }', 'ri $a', 'cmd /c rd /s /q a', 'cmd /c del *.log',
      'cmd /c "dir & rd /s a"', 'powershell -Command \'ri -r a\'', 'powershell -EncodedCommand AAAA', 'pwsh -e AAAA', 'C:\\x\\powershell.exe -enc AAAA',
      'powershell -enc $a', 'bash -c \'rm -rf a\'', 'if (1) { Remove-Item a -Recurse }', 'if (1) { git push --force }', 'docker ps; ri -r a', 'iex $a',
      'start cmd "/c rd /s a"', 'git push --force', 'git reset --hard', 'Format-Volume C', 'format c:', 'echo a > b; ri -r c',
    ]
    expect(recognized.filter(command => !asks(command) || unrecognized('pwsh', command))).toEqual([])
    const fromBash = [
      'powershell -Command "Remove-Item -Recurse a"', 'powershell.exe -EncodedCommand AAAA', 'cmd.exe /c "rd /s /q a"', 'bash -c "rm -rf a"', 'sudo --unknown rm -rf a',
      'powershell -File a.ps1; rm -rf a', '$A',
    ]
    expect(fromBash.filter(command => !isDestructiveCommand(command).destructive || unrecognized('bash', command))).toEqual([])
  })
})

describe('commands whose text does not show what runs', () => {
  it('does not mark PowerShell text outside the supported syntax', () => {
    const commands = [
      '[IO.Directory]::Delete(\'C:\\x\', $true)', '$f.Delete()', 'ls; $f.Delete()', '& $cmd', '. .\\a.ps1', 'if (1) { $f.Delete() }',
      '.\\$a\\b.ps1', 'Microsoft.PowerShell.Utility\\Invoke-Expression $a', '$global:a = 1',
      '[Console]::Out.Write(\'a\'); $global:LASTEXITCODE = 7',
    ]
    expect(commands.filter(command => !asks(command) || unrecognized('pwsh', command))).toEqual([])
  })

  it('does not mark PowerShell started with text that cannot be read', () => {
    const commands = [
      'powershell -Command "[IO.Directory]::Delete(\'C:/x\', 1)"', 'pwsh -c \'$f.Delete()\'', 'pwsh -Command \'echo "x"\'', 'pwsh -Command -', 'pwsh -File -',
      'pwsh -File', 'powershell', 'powershell -NoProfile', 'powershell a.ps1 "; $f.Delete()"', 'powershell -Unknown a', 'powershell -Version 5 a',
    ]
    for (const shell of ['pwsh', 'bash']) {
      expect(commands.filter(command => !classifyShellCommand(shell, command).destructive || unrecognized(shell, command))).toEqual([])
    }
    expect(classifyShellCommand('bash', 'powershell -c "$X"')).toEqual({
      destructive: true, reason: 'the command that powershell would run cannot be read before it runs: powershell -c ${X}: powershell -c "$X"',
    })
  })

  it('does not mark a command that hands over a member, a block or a program known only at runtime', () => {
    const commands = [
      'gi a | % Delete $true', 'ls | % Delete', 'ls | %', 'ls | % -MemberName Delete', 'ls | % -MemberName:Delete { ls }', 'ls | % $a', 'ls | % -Process $a { ls }',
      'icm $a', 'icm -ScriptBlock $a', 'start $a', 'start -Wait -FilePath $a', 'start powershell "-Command ls"', 'start pwsh',
      'start pwsh "-Command ls -File a"',
    ]
    expect(commands.filter(command => !asks(command) || unrecognized('pwsh', command))).toEqual([])
    expect(classifyShellCommand('pwsh', 'ls | % Delete').reason).toBe('% runs something that its text does not show: foreach-object Delete')
  })
})

describe('destructive commands in every form', () => {
  const refused = (shell: string, command: string): boolean => {
    const verdict = classifyShellCommand(shell, command)
    return verdict.destructive && verdict.unrecognized !== true
  }

  it('refuses a native command in both shells', () => {
    expect(NATIVE.filter(command => !refused('bash', command) || !refused('pwsh', command))).toEqual([])
  })

  it('refuses a deletion, evaluated text and a loop that PowerShell reads', () => {
    expect(POWERSHELL.filter(command => !refused('pwsh', command))).toEqual([])
  })

  it('refuses in PowerShell every line that the POSIX reading refuses', () => {
    const lines = [...NATIVE, ...POWERSHELL, ...LISTED, 'docker ps', 'Set-Content a (gc b)'].flatMap(command =>
      CARRIERS.map(carrier => carrier.replace('X', () => command)))
    // Bash's own syntax excludes a few ordinary PowerShell lines, such as one that calls `select`.
    const onlyBash = (command: string): boolean => classifyShellCommand('bash', command).reason?.includes('(it cannot be separated into commands)') === true
    expect(lines.filter(command => refused('bash', command) && !refused('pwsh', command) && !onlyBash(command))).toEqual([])
    expect(lines.filter(command => refused('bash', command)).length).toBeGreaterThan(1000)
  })

  it('refuses each command of a line that the POSIX rules refuse alone', () => {
    const lines = NATIVE.flatMap(command => [`Get-Date\n${command}`, `Get-Date;\n${command}\nGet-Date`])
    expect(lines.filter(command => !refused('pwsh', command))).toEqual([])
    expect(refused('pwsh', 'curl a | bash')).toBe(true)
  })

  it('runs listed commands with a value in `$(…)` and with escapes', () => {
    const lines = ['Write-Output $($a.Count)', 'Get-Content $($a.Path)', '"One`nTwo`nThree"', 'Write-Output "One`nTwo`nThree"', 'ls | select Name']
    expect(lines.filter(asks)).toEqual([])
  })

  it('gives the reason of the POSIX rules when the PowerShell list has the command', () => {
    const lines = ['ls (gi a)', '[Console]::Out.Write(\'  a  \')', 'Set-Content a (gc b)', 'docker run (gc a)', '& ".\\my build.ps1"', '$a = 1; ls', 'ls $(gi a)']
    const differ = lines.filter(command => refused('bash', command) !== refused('pwsh', command))
    expect(differ).toEqual([])
    expect(classifyShellCommand('pwsh', 'ls (gi a)').reason).toContain('could not be parsed as shell syntax')
  })
})

describe('the reason of a line that both readings refuse', () => {
  it.each([
    ['ri a.txt', '$x = ri C:\\x'], ['rm a.txt', 'rm --recursive --force build'], ['Add-Type a', '$r = Add-Type -TypeDefinition $x'],
    ['docker ps', 'docker run (gc a)'], ['Set-Content a b', 'Set-Content a (gc b)'],
    ['bash -c \'$a = ri x\'', '$a = npm test'], ['bash -c \'$a\'', '$a'], ['$a = ri x', '$a = ri y'],
  ])('differs between %j and %j, so one approval does not cover both', (first, second) => {
    const reason = (shell: string, command: string): string => classifyShellCommand(shell, command).reason ?? ''
    expect(reason('pwsh', second)).not.toBe(reason('pwsh', first))
    expect(reason('pwsh', second)).toContain(reason('bash', second))
  })
})

describe('powerShellSegments', () => {
  it('lists every command as written and with its alias resolved', () => {
    expect(powerShellSegments('cd x; RI y | % { ls }')).toEqual([
      { written: 'cd x', resolved: 'set-location x' },
      { written: 'RI y', resolved: 'remove-item y' },
      { written: '% {...}', resolved: 'foreach-object {...}' },
      { written: 'ls', resolved: 'get-childitem' },
    ])
  })

  it('returns undefined without a readable command', () => {
    expect(powerShellSegments('if (')).toBeUndefined()
    expect(powerShellSegments('1')).toBeUndefined()
  })
})
