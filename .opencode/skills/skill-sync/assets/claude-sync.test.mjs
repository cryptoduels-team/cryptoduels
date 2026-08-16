/**
 * claude-sync.test.mjs — TDD tests for the OpenCode → Claude Code skill converter.
 *
 * ALL TESTS MUST FAIL (RED phase). The module under test
 * (`./.opencode/skills/skill-sync/assets/claude-sync.mjs`) does NOT exist yet.
 *
 * Run with:
 *   node ../../../../../node_modules/vitest/vitest.mjs run \
 *     --config vitest.config.mjs --passWithNoTests
 *   (run from this directory)
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  mkdirSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = join(__dirname);

// ---------------------------------------------------------------------------
// Fixture factories
// ---------------------------------------------------------------------------

/**
 * Build a minimal OpenCode-style SKILL.md content given frontmatter fields.
 */
function makeSkillContent(fmFields, body) {
  body = body || '## Body content\n\nSome skill instructions here.';
  var fmLines = [
    'name: ' + fmFields.name,
    'description: ' + fmFields.description,
  ];
  if (fmFields._multiline) {
    // multiline description via >- YAML (same pattern as vitest-worker-testing skill)
    fmLines[1] = 'description: >-\n' + fmFields.description.split('\n').join('\n  ');
  }
  if (fmFields.trigger) fmLines.push('trigger: "' + fmFields.trigger + '"');
  if (fmFields.scope) fmLines.push('scope: ' + fmFields.scope);
  if (typeof fmFields.auto_invoke === 'object' && fmFields.auto_invoke !== null) {
    fmLines.push('auto_invoke:');
    var items = Array.isArray(fmFields.auto_invoke) ? fmFields.auto_invoke : [fmFields.auto_invoke];
    for (var i = 0; i < items.length; i++) {
      fmLines.push('  - "' + items[i] + '"');
    }
  } else if (fmFields.auto_invoke === false) {
    fmLines.push('auto_invoke: false');
  }
  if (fmFields['allowed-tools']) {
    fmLines.push('allowed-tools: ' + fmFields['allowed-tools']);
  }

  return '---\n' + fmLines.join('\n') + '\n---\n\n' + body;
}

// ---------------------------------------------------------------------------
// Test fixtures directory (tmp dir cleanup)
// ---------------------------------------------------------------------------

var tmpDir = '';

beforeEach(() => {
  tmpDir = mkdtempSync(tmpdir() + '/claude-sync-test-');
});

afterEach(() => {
  if (tmpDir && existsSync(tmpDir)) {
    rmSync(tmpDir, { recursive: true, force: true });
  }
  tmpDir = '';
});

// ===========================================================================
// TEST 1 — Conversión de frontmatter OpenCode → Claude
// ===========================================================================

describe('Test 1 — convertFrontmatter', () => {
  var convertFrontmatter;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      convertFrontmatter = mod.convertFrontmatter;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('fusiona trigger en description y elimina campos obsoletos', () => {
    // Arrange — fixed known input
    var input = {
      name: 'foo-bar',
      description: 'Hace X para Y',
      trigger: 'cuando X',
      scope: 'root',
      auto_invoke: ['accion x', 'accion y'],
      'allowed-tools': 'Read, Edit',
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert — literal expected values, NOT recomputed
    expect(result.name).toBe('foo-bar');
    expect(result.description).toContain('Hace X para Y');
    expect(result.description).toContain('Trigger: cuando X');
    // Claude Code NO tiene estos campos
    expect(result).not.toHaveProperty('trigger');
    expect(result).not.toHaveProperty('scope');
    expect(result).not.toHaveProperty('auto_invoke');
    expect(result.allowed_tools).toEqual(['Read', 'Edit']);
  });

  it('maneja multiline description ( >- YAML)', () => {
    // Arrange
    var input = {
      name: 'multi-desc',
      description: 'Primera linea.\n  Segunda linea.\n  Tercera.',
      trigger: 'trigger test',
      scope: 'shared',
      auto_invoke: ['acción'],
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert
    expect(result.name).toBe('multi-desc');
    expect(result.description).toContain('Primera linea.');
    expect(result.description).toContain('Segunda linea.');
    expect(result).not.toHaveProperty('trigger');
  });

  it('preserva allowed-tools cuando esta ausente', () => {
    // Arrange
    var input = {
      name: 'no-tools',
      description: 'Sin allowed-tools',
      trigger: 'test',
      scope: 'shared',
      auto_invoke: ['algo'],
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert
    expect(result.name).toBe('no-tools');
    expect(result.allowed_tools).toBeUndefined();
  });

  it('maneja allowed-tools simple (string)', () => {
    // Arrange
    var input = {
      name: 'single-tool',
      description: 'Un tool',
      trigger: 'test',
      scope: 'root',
      auto_invoke: [],
      'allowed-tools': 'Bash',
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert
    expect(result.allowed_tools).toEqual(['Bash']);
  });

  it('convierte metadata extra sin perderla si se pasa por parametro', () => {
    // Arrange — metadata de OpenCode se descarta (Claude no lo usa)
    var input = {
      name: 'with-meta',
      description: 'Con metadata',
      trigger: 'todo',
      scope: 'backend',
      auto_invoke: ['x'],
      metadata: { filePattern: '*.ts', bashPattern: 'vitest', priority: 85 },
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert
    expect(result.name).toBe('with-meta');
    // metadata se descarta porque Claude no lo tiene
    expect(result).not.toHaveProperty('metadata');
  });

  it('agrega disable_model_invocation=false cuando no se especifica otro valor', () => {
    // Arrange
    var input = {
      name: 'default-disable',
      description: 'Default',
      trigger: 'test',
      auto_invoke: ['x'],
    };

    // Act
    var result = convertFrontmatter(input);

    // Assert
    expect(result).toHaveProperty('disable_model_invocation', false);
  });
});

// ===========================================================================
// TEST 2 — Cuerpo preservado byte-idéntico
// ===========================================================================

describe('Test 2 — cuerpo byte-idéntico', () => {
  var convertSkill;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      convertSkill = mod.convertSkill;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('copia el body (todo despues del closing ---) sin modificarlo', () => {
    // Arrange
    var knownBody = [
      '## Section with special chars: áéíóú ñ Æ Ø',
      '',
      '```typescript',
      'const x = "hello";',
      '```',
      '',
      '- bullet 1',
      '- bullet 2 with `code`',
      '',
      'End of section.',
    ].join('\n');

    var srcDir = join(tmpDir, 'test-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'byte-preserve',
      description: 'Test body preservation',
      trigger: 'test trigger',
      scope: 'root',
      auto_invoke: ['action'],
    }, knownBody));

    var destDir = join(tmpDir, 'dest');

    // Act
    convertSkill(srcDir, destDir);

    // Assert — read output and verify body is identical
    var outputPath = join(destDir, 'SKILL.md');
    expect(existsSync(outputPath)).toBe(true);
    var outputContent = readFileSync(outputPath, 'utf-8');

    // Body portion must be exact byte match
    var bodyMatch = outputContent.match(/---\n[\s\S]*\n---\n\n([\s\S]*)$/);
    expect(bodyMatch).not.toBeNull();
    expect(bodyMatch[1]).toBe(knownBody);
  });

  it('mantiene CRLF si el original usa CRLF', () => {
    // Arrange — force CRLF line endings
    var crlfContent = makeSkillContent({
      name: 'crlf-test',
      description: 'CRLF test',
      trigger: 'test',
      scope: 'root',
      auto_invoke: ['x'],
    }, 'line1\r\nline2\r\nline3\r\n');

    var srcDir = join(tmpDir, 'crlf-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), crlfContent);

    var destDir = join(tmpDir, 'dest-crlf');

    // Act
    convertSkill(srcDir, destDir);

    // Assert — body portion preserves CRLF
    var outputContent = readFileSync(join(destDir, 'SKILL.md'), 'utf-8');
    expect(outputContent).toContain('line1\r\nline2\r\nline3\r\n');
  });
});

// ===========================================================================
// TEST 3 — Exclusiones (shouldInclude)
// ===========================================================================

describe('Test 3 — shouldInclude exclusiones', () => {
  var shouldInclude;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      shouldInclude = mod.shouldInclude;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('excluye SKILL.md MERGED (primeras 5 lineas contienen "MERGED into")', () => {
    // Arrange
    var mergedContent = 'MERGED into another-skill\n\nSome body';

    // Assert
    expect(shouldInclude(join(tmpDir, 'merged'), mergedContent, {})).toBe(false);
  });

  it('excluye skill con auto_invoke: false', () => {
    // Assert
    expect(shouldInclude(join(tmpDir, 'disabled'), '', { auto_invoke: false, name: 'x', scope: 'root' })).toBe(false);
  });

  it('excluye directorios vendor/ y _shared/', () => {
    // Arrange
    var validContent = makeSkillContent({ name: 'v', scope: 'root', auto_invoke: [], trigger: '' });

    // Assert
    expect(shouldInclude(join(tmpDir, 'vendor', 'skill'), validContent, { name: 'v' })).toBe(false);
    expect(shouldInclude(join(tmpDir, '_shared', 'skill'), validContent, { name: 'v' })).toBe(false);
  });

  it('excluye archivo sin frontmatter (parseFrontmatter devuelve null)', () => {
    // Assert
    expect(shouldInclude(join(tmpDir, 'no-fm'), 'no frontmatter here\n---\n', null)).toBe(false);
  });

  it('incluye skill normal', () => {
    // Arrange
    var normalContent = makeSkillContent({
      name: 'normal-skill',
      description: 'Hace algo util',
      trigger: 'cuando se necesita',
      scope: 'shared',
      auto_invoke: ['accion'],
    });

    // Act + Assert
    expect(shouldInclude(join(tmpDir, 'normal'), normalContent, {
      name: 'normal-skill',
      scope: 'shared',
      auto_invoke: ['accion'],
    })).toBe(true);
  });

  it('excluye si name esta ausente (vacío)', () => {
    // Arrange
    var noNameContent = makeSkillContent({
      description: 'Sin nombre',
      trigger: 'test',
      scope: 'root',
      auto_invoke: ['x'],
      name: '',
    });

    // Assert
    expect(shouldInclude(join(tmpDir, 'no-name'), noNameContent, { name: '', scope: 'root', auto_invoke: ['x'] })).toBe(false);
  });
});

// ===========================================================================
// TEST 4 — Referencias y assets copiados
// ===========================================================================

describe('Test 4 — referencias y assets copiados', () => {
  var convertSkill;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      convertSkill = mod.convertSkill;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('copia subdirectorios references/ y assets/ completos al destino', () => {
    // Arrange
    var srcDir = join(tmpDir, 'skill-with-refs');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'refs-test',
      description: 'Con references',
      trigger: 'test',
      scope: 'shared',
      auto_invoke: ['x'],
    }));

    var refsDir = join(srcDir, 'references');
    mkdirSync(refsDir, { recursive: true });
    writeFileSync(join(refsDir, 'detail.md'), '# Detail section\n\nDeep content.');

    var assetsDirDir = join(srcDir, 'assets');
    mkdirSync(assetsDirDir, { recursive: true });
    writeFileSync(join(assetsDirDir, 'diagram.txt'), 'ASCII art diagram here');

    var destDir = join(tmpDir, 'dest-refs');

    // Act
    convertSkill(srcDir, destDir);

    // Assert
    expect(existsSync(join(destDir, 'references', 'detail.md'))).toBe(true);
    expect(readFileSync(join(destDir, 'references', 'detail.md'), 'utf-8')).toBe('# Detail section\n\nDeep content.');

    expect(existsSync(join(destDir, 'assets', 'diagram.txt'))).toBe(true);
    expect(readFileSync(join(destDir, 'assets', 'diagram.txt'), 'utf-8')).toBe('ASCII art diagram here');
  });

  it('no rompe con skill que no tiene references/ ni assets/', () => {
    // Arrange
    var srcDir = join(tmpDir, 'minimal-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'minimal',
      description: 'Minimal',
      trigger: 'test',
      scope: 'root',
      auto_invoke: ['x'],
    }));

    var destDir = join(tmpDir, 'dest-minimal');

    // Act + Assert — no debe throw
    expect(function() { return convertSkill(srcDir, destDir); }).not.toThrow();
    expect(existsSync(join(destDir, 'SKILL.md'))).toBe(true);
  });
});

// ===========================================================================
// TEST 5 — Idempotencia
// ===========================================================================

describe('Test 5 — idempotencia', () => {
  var convertSkill;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      convertSkill = mod.convertSkill;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('ejecutar dos veces produce byte-identicos (sin drift)', () => {
    // Arrange
    var srcDir = join(tmpDir, 'idempotent-skill');
    mkdirSync(srcDir, { recursive: true });
    var knownBody = '# Step 1\n\nDo thing.\n\n# Step 2\n\nDo other thing.';
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'idempotent',
      description: 'Idempotent test',
      trigger: 'test x',
      scope: 'shared',
      auto_invoke: ['x', 'y'],
      'allowed-tools': 'Read, Edit, Bash',
    }, knownBody));

    var destDir = join(tmpDir, 'dest-idem');
    mkdirSync(destDir, { recursive: true });

    // Act — first run
    convertSkill(srcDir, destDir);
    var firstRun = readFileSync(join(destDir, 'SKILL.md'), 'utf-8');

    // Act — second run
    convertSkill(srcDir, destDir);
    var secondRun = readFileSync(join(destDir, 'SKILL.md'), 'utf-8');

    // Assert — byte-identical
    expect(secondRun).toBe(firstRun);
  });

  it('no duplica secciones al rerun (sin append)', () => {
    // Arrange
    var srcDir = join(tmpDir, 'no-dup-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'no-dup',
      description: 'No duplicar',
      trigger: 'test',
      scope: 'root',
      auto_invoke: ['x'],
    }));

    var destDir = join(tmpDir, 'dest-no-dup');
    mkdirSync(destDir, { recursive: true });

    // Act — dos runs
    convertSkill(srcDir, destDir);
    var content = readFileSync(join(destDir, 'SKILL.md'), 'utf-8');
    var firstBodyCount = (content.match(/### Claude Code Skill/) || []).length;

    convertSkill(srcDir, destDir);
    content = readFileSync(join(destDir, 'SKILL.md'), 'utf-8');
    var secondBodyCount = (content.match(/### Claude Code Skill/) || []).length;

    // Assert — no debería duplicar la sección generada
    expect(secondBodyCount).toBe(firstBodyCount);
  });
});

// ===========================================================================
// TEST 6 — Flags CLI: --dry-run y --check
// ===========================================================================

describe('Test 6 — flags CLI', () => {
  var cliMain;
  var convertSkill;

  beforeEach(async () => {
    try {
      var mod = await import(
        join(ASSETS_DIR, 'claude-sync.mjs') + '?t=' + Date.now()
      );
      cliMain = mod.cliMain;
      convertSkill = mod.convertSkill;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('--dry-run NO escribe archivos al destino', () => {
    // Arrange
    var srcDir = join(tmpDir, 'dryrun-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'dryrun',
      description: 'Dry run test',
      trigger: 'x',
      scope: 'root',
      auto_invoke: ['x'],
    }));

    var destDir = join(tmpDir, 'dest-dryrun');
    mkdirSync(destDir, { recursive: true });

    // Act — simular CLI con --dry-run (cliMain(argv[]) estilo process.argv)
    expect(function() { return cliMain(['node', 'claude-sync.mjs', '--dry-run', '--src', tmpDir, '--dest', destDir]); }).not.toThrow();

    // Assert — dest debe estar vacio (no SKILL.md ni carpeta skill/)
    var existingFiles = readdirSync(destDir).filter(function(f) { return f !== '.' && f !== '..'; });
    expect(existingFiles.length).toBe(0);
  });

  it('--check devuelve exit code 0 cuando esta en sync', async () => {
    // Arrange
    var srcDir = join(tmpDir, 'checkout-skill');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'SKILL.md'), makeSkillContent({
      name: 'checkout',
      description: 'Check sync',
      trigger: 'y',
      scope: 'root',
      auto_invoke: ['y'],
    }));

    var destDir = join(tmpDir, 'dest-checkout');
    mkdirSync(destDir, { recursive: true });

    // Use convertSkill directly to generate the exact expected output
    var expectedDestDir = join(destDir, 'checkout-skill');
    convertSkill(srcDir, expectedDestDir);

    writeFileSync(join(destDir, 'CLAUDE.md'),
      '<!-- claude-skill-sync:begin -->\n| Skill | Descripcion |\n|-------|------------|\n| checkout | Check sync Trigger: y |\n<!-- claude-skill-sync:end -->');

    // Act — pass tmpDir as --src so cliMain finds checkout-skill subdir
    var result = await cliMain(['node', 'claude-sync.mjs', '--check', '--src', tmpDir, '--dest', destDir]);

    // Assert — exit code 0 = sync
    expect(result).toBe(0);
  });

  it('--check devuelve exit code 1 cuando NO esta en sync', async () => {
    // Arrange — source y dest diferentes
    var srcDir = join(tmpDir, 'checksrc');
    mkdirSync(srcDir, { recursive: true });
    var srcSkillDir = join(srcDir, 'changed-skill');
    mkdirSync(srcSkillDir, { recursive: true });
    writeFileSync(join(srcSkillDir, 'SKILL.md'), makeSkillContent({
      name: 'changed',
      description: 'Modificado',
      trigger: 'z',
      scope: 'root',
      auto_invoke: ['z'],
    }));

    var destDir = join(tmpDir, 'checkdest');
    mkdirSync(destDir, { recursive: true });
    var destSkillDir = join(destDir, 'changed-skill');
    mkdirSync(destSkillDir, { recursive: true });
    // Write Claude Code formatted content that differs from source's converted output
    var differentContent = [
      '---',
      'name: original',
      'description: Original',
      '---',
      '',
      '### Original body',
      '',
      'Not the same.',
    ].join('\n');
    writeFileSync(join(destSkillDir, 'SKILL.md'), differentContent);

    // Act
    var result = await cliMain(['node', 'claude-sync.mjs', '--check', '--src', srcDir, '--dest', destDir]);

    // Assert — exit code 1 = out of sync
    expect(result).toBe(1);
  });
});

// ===========================================================================
// TEST 7 — Sentinels/Catalogo Claude (CLAUDE.md)
// ===========================================================================

describe('Test 7 — Sentinels/Catalogo CLAUDE.md', () => {
  var updateClaudeCatalog;

  beforeEach(async () => {
    try {
      var mod = await import(join(ASSETS_DIR, 'claude-sync.mjs'));
      updateClaudeCatalog = mod.updateClaudeCatalog;
    } catch (err) {
      throw new Error('Failed to import claude-sync.mjs: ' + err.message);
    }
  });

  it('reemplaza la seccion entre sentinels existentes', () => {
    // Arrange — CLAUDE.md con sentinels ya presentes
    var existingContent = [
      '# Claude Skills',
      '',
      'Some intro text that must be preserved.',
      '',
      '<!-- claude-skill-sync:begin -->',
      '| Skill | Descripcion |',
      '|-------|------------|',
      '| old-skill | Vieja descripcion |',
      '<!-- claude-skill-sync:end -->',
      '',
      'Some outro text that must also be preserved.',
    ].join('\n');

    var skillsMeta = [
      { name: 'new-skill-a', description: 'Primera skill' },
      { name: 'new-skill-b', description: 'Segunda skill' },
    ];

    // Act
    var result = updateClaudeCatalog(existingContent, skillsMeta);

    // Assert — intro y outro preservados, seccion reemplazada
    expect(result).toContain('Some intro text that must be preserved.');
    expect(result).toContain('Some outro text that must also be preserved.');
    expect(result).not.toContain('old-skill');
    expect(result).toContain('new-skill-a');
    expect(result).toContain('new-skill-b');
    expect(result).toContain('Primera skill');
    expect(result).toContain('Segunda skill');
  });

  it('NO escribe y lanza error sin sentinels', () => {
    // Arrange
    var noSentinelContent = [
      '# No Sentinels',
      '',
      'This file has no sentinel markers.',
    ].join('\n');

    var skillsMeta = [{ name: 'test', description: 'Test skill' }];

    // Act + Assert — debe lanzar con mensaje claro
    expect(function() { return updateClaudeCatalog(noSentinelContent, skillsMeta); }).toThrow('sentinel');
  });

  it('genera tabla | Skill | Descripcion | correcta', () => {
    // Arrange
    var skillsMeta_ = [
      { name: 'tab-test', description: 'Testing tabla format' },
    ];
    var existingWithSentinels = [
      '<!-- claude-skill-sync:begin -->',
      '',
      '<!-- claude-skill-sync:end -->',
    ].join('\n');

    // Act
    var result = updateClaudeCatalog(existingWithSentinels, skillsMeta_);

    // Assert — tabla markdown valid
    expect(result).toContain('| Skill | Descripcion |');
    expect(result).toContain('| ------- | ----------- |');
    expect(result).toContain('| tab-test | Testing tabla format |');
  });

  it('mantiene contenido FUERA de sentinels intacto', () => {
    // Arrange
    var content = [
      '# Claude Code Skills Index',
      '',
      'Generated catalog. DO NOT EDIT MANUALLY.',
      '',
      '## Quick Start',
      '',
      '1. Install skills',
      '2. Done',
      '',
      '<!-- claude-skill-sync:begin -->',
      '<!-- claude-skill-sync:end -->',
      '',
      '## Notes',
      '',
      'Skills sync automatically.',
    ].join('\n');

    // Act
    var result = updateClaudeCatalog(content, [{ name: 'n', description: 'd' }]);

    // Assert — secciones fuera de sentinels intactas
    var lines = result.split('\n');
    expect(lines[0]).toBe('# Claude Code Skills Index');
    expect(lines[2]).toBe('Generated catalog. DO NOT EDIT MANUALLY.');
    expect(lines[4]).toBe('## Quick Start');
    expect(lines[lines.length - 3]).toBe('## Notes');
    expect(lines[lines.length - 1]).toBe('Skills sync automatically.');
  });
});

// ===========================================================================
// TEST AUXILIAR — Verificar que TODOS fallan (RED guard)
// ===========================================================================

describe('RED Guard — Verificar modulo ya existe (GREEN phase)', () => {
  it('claude-sync.mjs EXISTE — confirma fase GREEN activa', () => {
    var modulePath = join(ASSETS_DIR, 'claude-sync.mjs');
    expect(existsSync(modulePath)).toBe(true);
  });
});