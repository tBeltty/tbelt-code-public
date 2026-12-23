/** Commands that `readBash` finds in Bash text, and the syntax that it refuses. */

import { describe, expect, it } from 'vitest'
import type { BashCommand } from '@deepseek-ai/dsh-destructive-command-policy'
import { joinBashLines, readBash } from '@deepseek-ai/dsh-destructive-command-policy'

/** Each text with the commands expected in it, in the order they are read. */
type Readings = readonly (readonly [text: string, commands: readonly string[]])[]

const names = (commands: readonly BashCommand[] | undefined): string[] | undefined =>
  commands?.map(({ words }) => words.map(word => word.text).join(' '))

const read = (text: string): string[] | undefined => names(readBash(text))

function expectReadings(readings: Readings): void {
  expect(readings.map(([text]) => [text, read(text)])).toEqual(readings)
}

describe('readBash: lists of commands', () => {
  it('reads every line and separator', () => {
    expectReadings([
      ['cd a\nls -la', ['cd a', 'ls -la']],
      ['\n\ncd a\n\n  ls\n', ['cd a', 'ls']],
      ['a; b & c && d || e | f |& g', ['a', 'b', 'c', 'd', 'e', 'f', 'g']],
      ['a &&\n b ||\n c |\n d', ['a', 'b', 'c', 'd']],
      ['a &\nb', ['a', 'b']],
      ['a # b\nc', ['a', 'c']],
      ['# a\nb#c', ['b#c']],
      ['a &> log; b &>> log', ['a', 'b']],
    ])
  })

  it('joins a continued line and keeps a trailing backslash', () => {
    expectReadings([
      ['ls \\\n  -la', ['ls -la']],
      ['l\\\ns a', ['ls a']],
      ['ls "a\\\nb"', ['ls ab']],
      ['ls \\\n', ['ls']],
      ['ls \\', ['ls \\']],
      ['i\\\nf a; then b; fi', ['a', 'b']],
      ['!\\\n a', ['a']],
    ])
  })

  it('reads groups, subshells, negation and time', () => {
    expectReadings([
      ['{ a; b; }', ['a', 'b']],
      ['(a; b) > log', ['a', 'b']],
      ['(a\nb)', ['a', 'b']],
      ['! a', ['a']],
      ['! { a; } | b', ['a', 'b']],
      ['time a', ['a']],
      ['time -p a', ['a']],
      ['time ! { a; }', ['a']],
      ['time -v a', ['time -v a']],
      ['time', ['time']],
      ['time; a', ['time', 'a']],
    ])
  })
})

describe('readBash: compound commands', () => {
  it('reads conditions and every branch', () => {
    expectReadings([
      ['if a; then b; elif c; then d; elif e; then f; else g; fi', ['a', 'b', 'c', 'd', 'e', 'f', 'g']],
      ['if a\nthen\n  b\nfi\nc', ['a', 'b', 'c']],
      ['if (a) then { b; } fi', ['a', 'b']],
      ['if [ -f x ]; then a; fi', ['[ -f x ]', 'a']],
      ['case "$x" in a) b;; (c|d) e;& f) ;;& *) g; esac; h', ['b', 'e', 'g', 'h']],
      ['case x in\n  a)\n    b\n    ;;\nesac', ['b']],
    ])
  })

  it('reads loops', () => {
    expectReadings([
      ['while a; do b; done < file', ['a', 'b']],
      ['until a\ndo\nb\ndone', ['a', 'b']],
      ['for x in 1 2 $(a); do b "$x"; done', ['a', 'b ${x}']],
      ['for x in 1 2\ndo a; done', ['a']],
      ['for x; do a; done', ['a']],
      ['for x do a; done', ['a']],
      ['for x in 1; { a; }', ['a']],
      ['for ((i = 0; i < 3; i++)); do a; done', ['a']],
      ['for (( ; ; )) { a; }', ['a']],
      ['select x in 1; do a; done', ['a']],
    ])
  })

  it('reads tests, arithmetic and functions', () => {
    expectReadings([
      ['[[ -f x && ( $y == $(a) || z < b ) ]] && c', ['a', 'c']],
      ['[[ $x =~ ^(a|b)$ ]]; c', ['c']],
      ['[[ a ||\n b ]]; c', ['c']],
      ['[[ x == <(a) ]]', ['a']],
      ['[[ x == @(a|$(b)) ]]', ['b']],
      ['((x = (1 + 2) * $(a))); b', ['a', 'b']],
      ['f() { a; }; f b', ['a', 'f b']],
      ['f ( )\n(a)', ['a']],
      ['function f { a; }', ['a']],
      ['function f() { a; } > log', ['a']],
    ])
  })
})

describe('readBash: words', () => {
  it('removes quotes and escapes', () => {
    expectReadings([
      ['a "b c" \'d "e\' f\\ g', ['a b c d "e f g']],
      ['"a"\'b\'c ""', ['abc ']],
      ['a "\\$x \\" \\n"', ['a $x " \\n']],
      ['a $"b"', ['a b']],
      ['a $\'\\x72\\155\\u0041\\U00000042\\n\\q\\\'\'', ['a rmAB\n\\q\'']],
      ['a $ "$" $% x=1', ['a $ $ $% x=1']],
      ['a {} b{c d}', ['a {} b{c d}']],
      ['a -d $\'\\0\' b', ['a -d  b']],
      ['a $\'b\\0c\'d $\'\\x00\'', ['a bd ']],
      ['a $\'\\ca\\c?\\c\\\\b\\c\\\'\' $\'\\c@b\'', ['a \x01\x7F\x1Cb\x1C\' ']],
      ['a [b c[1 d', ['a [b c[1 d']],
      ['a [ ] b]', ['a [ ] b]']],
    ])
  })

  it('reads the commands of substitutions and shows them as placeholders', () => {
    expectReadings([
      ['a $(b "$(c)") `d \\`e\\``', ['c', 'b $(...)', 'e', 'd $(...)', 'a $(...) $(...)']],
      ['a "x `b \\"c d\\"` y"', ['b c d', 'a x $(...) y']],
      ['a <(b) >(c)', ['b', 'c', 'a <(...) >(...)']],
      ['a ${x:-$(b)} "${y[$(c)]}"', ['b', 'c', 'a ${x} ${y}']],
      ['a $((1 + $(b)))', ['b', 'a $((...))']],
      ['x=$(a) y[$(b)]=1', ['a', 'b']],
      ['x=(1 $(a)\n # note\n 2)', ['a']],
      ['a > "$(b)"', ['b', 'a']],
      ['a <<< "$(b)"', ['b', 'a']],
      ['a $(\nb\nc\n)', ['b', 'c', 'a $(...)']],
      ['a $(case x in x) b;; esac)', ['b', 'a $(...)']],
      ['a $(b # )\n)', ['b', 'a $(...)']],
      ['$(<file)', ['$(...)']],
      ['a "${x:-\'b\'}" "${x%\'$y\'}"', ['a ${x} ${x}']],
      ['a $[1 + y[2] % 16#f] $[$(b) - 1]', ['b', 'a $((...)) $((...))']],
    ])
  })

  it('reads parameter expansions', () => {
    const expansions = [
      '${x}', '${#x}', '${x%.*}', '${x//a b/c}', '${x/#\\}/}', '${x:1:2}', '${x^^}', '${x@Q}', '${!x}', '${x[0]}', '${x[@]}', '${!x@}', '${x:-\'}\'}',
      '${x:-$\'}\'}', '${x:-"}"}', '$1', '$?', '$#', '$@',
    ]
    expect(expansions.filter(expansion => read(`a ${expansion}\nb`)?.[1] !== 'b')).toEqual([])
  })
})

describe('readBash: what belongs to a command', () => {
  const command = (text: string, name = 'z') => readBash(text)?.find(({ words }) => words[0]?.text === name)

  it('gives the text of the command alone', () => {
    const texts = ['A=1 z "b c" > log', 'z 2>&1', 'z \\\n -a', 'z $(b; c)', '> log z']
    const placed = texts.flatMap(text => [text, `a\n${text} # d\nb`, `if a; then ${text}; fi`, `a | ${text} && b`, `(${text})`, `$(\n${text}\n)`].map(whole => [text, command(whole)?.source]))
    expect(placed.filter(([text, source]) => source !== text)).toEqual([])
  })

  it('marks a word with a runtime value', () => {
    expect(command('z a "$b" c$(d) `e` $((1)) \'$f\' *')?.words.map(word => word.hasExpansion)).toEqual([false, false, true, true, true, true, false, false])
  })

  it('names the commands that give it its input', () => {
    const input = (text: string): string[] | undefined => names(command(text)?.inInput)
    expect([
      'a | z', 'a | b | z', 'a; b | z', 'a | (b; z)', 'a | if z; then c; fi', 'a | { b | z; }', 'a | echo `z`', '(a; b) | z', 'z | a', 'a | b; z', 'a | z < f', 'a | z 3< f', 'z <<< "$(a)"', 'z <<< $(a) > $(b)',
    ].map(input)).toEqual([['a'], ['a', 'b'], ['b'], ['a'], ['a'], ['a', 'b'], ['a'], ['a', 'b'], [], [], [], ['a'], ['a'], ['a']])
  })
})

describe('readBash: here-documents', () => {
  it('leaves the body out and reads on after it', () => {
    expectReadings([
      ['cat <<EOF\nrm -rf x\nEOF\na', ['cat', 'a']],
      ['cat <<\'EOF\' > f && b\n$(c) "\nEOF\na', ['cat', 'b', 'a']],
      ['cat <<"E F"\nx\nE F\na', ['cat', 'a']],
      ['cat <<\\EOF\n`c`\nEOF', ['cat']],
      ['cat <<-EOF\n\tx\n\tEOF\na', ['cat', 'a']],
      ['cat <<A <<B\na\nA\nb\nB\nc', ['cat', 'c']],
      ['a "$(cat <<\'EOF\'\nx (y\nEOF\n)"\nb', ['cat', 'a $(...)', 'b']],
      ['cat 3<<EOF\nx\nEOF', ['cat']],
    ])
  })

  it('reads the substitutions of an unquoted body', () => {
    expect(read('cat <<EOF\nx $(a) `b` ${c:-$(d)} \\$(e)\nEOF')?.toSorted()).toEqual(['a', 'b', 'cat', 'd'])
  })

  it('ends the body where Bash does when a line is continued', () => {
    expect(read('cat <<EOF\nx\\\nEOF\na\nEOF\nb')).toEqual(['cat', 'b'])
    expect(read('cat <<\'EOF\'\nx\\\nEOF\na')).toEqual(['cat', 'a'])
    expect(read('cat <<\\\nEOF\nx\nEOF\na')).toEqual(['cat', 'a'])
    expect(read('cat <<E\\\\\nx\nE\nE\\\na')).toEqual(['cat', 'a'])
    expect(read('cat <<\\\'"E"\nx\nE\n\'E\na')).toEqual(['cat', 'a'])
    expect(read('cat <<EOF \\\n> f\nx\nEOF\na')).toEqual(['cat', 'a'])
  })
})

describe('readBash: extended patterns', () => {
  it('reads a pattern as part of its word and lists its substitutions', () => {
    expectReadings([
      ['a !(b*) c@(d|"e f"|\'g\')h', ['a !(b*) c@(d|e f|g)h']],
      ['a +(b|?(c|*(d))) && e', ['a +(b|?(c|*(d)))', 'e']],
      ['a @($(b)|${c}|`d`)', ['b', 'd', 'a @($(...)|${c}|$(...))']],
      ['case x in @(a|b)) c;; esac', ['c']],
      ['f+() { a; }', ['a']],
      ['!(a)', ['a']],
    ])
  })

  it('refuses operators, blanks and comment signs inside', () => {
    const texts = ['a @(b c)', 'a @(b;c)', 'a @(b&c)', 'a @(#b)', 'a @(b\nc)', 'a @(b(c))', 'a @(<(b))', 'a @(b', 'a @(b|', `a ${'@(b'.repeat(60)}${')'.repeat(60)}`]
    expect(texts.filter(text => readBash(text) !== undefined)).toEqual([])
  })
})

describe('joinBashLines', () => {
  it('writes a blank for each line end after `&&`, `||` and `|`', () => {
    expect(joinBashLines('a &&\nb')).toBe('a && b')
    expect(joinBashLines('a && # c\n\n  b |\nd ||\n\te')).toBe('a && b | d || e')
    expect(joinBashLines('if a &&\nb; then c; fi\nd')).toBe('if a && b; then c; fi\nd')
  })

  it('keeps the other line ends and the text of here-documents', () => {
    for (const text of ['a\nb', 'a && b\n', '"a &&\nb"', 'cat <<E |\na\nE\nb', 'a \\\n&& b']) expect(joinBashLines(text)).toBe(text)
  })

  it('returns undefined for text that it cannot read', () => {
    expect(joinBashLines('a &&\nb )')).toBeUndefined()
  })
})

describe('readBash: refused text', () => {
  it('lists nothing for text without a command', () => {
    expect(['', ' \n', '# a', 'A=1', 'A=(1 2)', '> a', '((1))', 'case x in esac'].filter(text => read(text)?.length !== 0)).toEqual([])
  })

  it.each([
    ['unfinished text', [
      'a "b', 'a \'b', 'a $\'b', 'a `b', 'a $(b', 'a ${b', 'a $((1)', '(a', '{ a', 'a &&', 'a |', 'if a', 'if a; then b', 'if a; b; fi', 'while a; do b',
      'for x in a', 'for x in a b', 'case x in a) b', 'case x', 'case x in a', '[[ a', '((1', 'f()', 'x=(1', 'cat <<EOF\na', 'cat <<EOF', 'cat <<',
      'a "\\', 'a ${b\\', 'a $(cat <<EOF)', '!',
    ]],
    ['misplaced words and signs', [
      'a )', 'a; }', 'fi', 'a;; b', 'a ;& b', '; a', '& a', 'a (b)', 'a b() { c; }', 'x=1 f() { c; }', 'a=b(c)', 'then a', 'for 1 in a; do b; done', 'for x in a & do b; done',
      'case x of a) b;; esac', '[[ a & b ]]', '[[ a ; b ]]', 'function "f" { a; }', '((1) + 2; a)', '(( 1 ) )', 'a <', 'a > # b', 'case x in a) b;; esac esac',
    ]],
    ['constructs that are not read', [
      'coproc a', 'a $["1"]', 'a $[1;2]', 'a $[1 # 2]', 'a $[1', 'a ${x@P}', 'a ${x[0]@P}', 'a "${x:-\'$(b)\'}"', 'a "${x:-\'b"c\'}"', '((x["a"]))', '[[ a == # ]]', 'a[1 # ]=1; b', 'x=([1 # ]=1)', 'a $\\\n(b)',
      'a ${ b; }', 'a $\'\\c\'', 'export a[1 # ]=1', 'a $\'\\UFFFFFFFF\'', 'cat <<$x\n$x', 'a <<EOF "b\nc"\nEOF', 'a <<EOF $(b\n)\nEOF', 'cat <<EOF\nEOF)\nEOF', 'a 2\\\n>f',
      'cat <<E\\\n4\na\nE4\nb\nE', 'cat <<\\E\\\n4\na\nE4\nb\nE', 'cat <<\'E\'\\\n4\na\nE4\nb\nE', 'cat <<E\\\n\na\nE\nb', 'cat <<E$x\na\nE$x\nb\nE', 'cat <<E\'a\\b\'\na\nEa\\b\nb\nE',
      'cat <<E"4\\\n"\na\nE4\nb\nE', 'cat <<E\r\na\nE\r\nb\nE', 'cat <<E<(a)\na\nE', 'cat <<\\\n-E\na\n\tE\nb\n-E', 'cat <\\\n<E\na\nE', '(\\\n(a # $(b)\n))', 'a $(\\\n(b # $(c)\n))', 'a ${b@\\\nP}', 'a "`cat <<\'E\'\nE\\\n\nb\nE`"',
      `${'( '.repeat(60)}a${' )'.repeat(60)}`, `${'$('.repeat(60)}a${')'.repeat(60)}`,
    ]],
  ])('%s', (_group, texts) => {
    expect(texts.filter(text => readBash(text) !== undefined)).toEqual([])
  })
})
