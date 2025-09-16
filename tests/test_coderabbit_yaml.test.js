'use strict';

/**
 * CodeRabbit YAML config tests
 * - Framework: Compatible with Jest, Mocha, or Vitest
 * - Assertions: Node's built-in 'assert' (no new dependencies)
 * - YAML parser: prefers 'yaml', falls back to 'js-yaml'. If neither exists, tests are skipped.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

function getYamlParseFn() {
  try {
    const YAML = require('yaml');
    if (YAML && typeof YAML.parse === 'function') {
      return (text) => YAML.parse(text);
    }
  } catch (e) { /* not installed */ }
  try {
    const jsYaml = require('js-yaml');
    if (jsYaml && typeof jsYaml.load === 'function') {
      return (text) => jsYaml.load(text);
    }
  } catch (e) { /* not installed */ }
  return null;
}

const parseYAML = getYamlParseFn();

function locateConfigFile() {
  // Consider common locations and names
  const repoRoot = path.resolve(__dirname, '..');
  const candidates = [
    'coderabbit.yaml',
    'coderabbit.yml',
    '.coderabbit.yaml',
    '.coderabbit.yml',
    '.coderabbit/config.yaml',
    '.coderabbit/config.yml',
    '.github/coderabbit.yaml',
    '.github/coderabbit.yml'
  ];
  for (const rel of candidates) {
    const p = path.join(repoRoot, rel);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  // If not found in common spots, try a shallow scan for any coderabbit*.yml/yaml
  try {
    const entries = fs.readdirSync(repoRoot, { withFileTypes: true });
    for (const ent of entries) {
      const name = ent.name.toLowerCase();
      if (!ent.isFile()) continue;
      if (name.includes('coderabbit') && (name.endsWith('.yml') || name.endsWith('.yaml'))) {
        return path.join(repoRoot, ent.name);
      }
    }
  } catch (_) {}
  return null;
}

function loadConfig() {
  const cfgPath = locateConfigFile();
  assert(cfgPath, 'CodeRabbit configuration file not found in expected locations.');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  assert(raw && raw.trim().length > 0, 'CodeRabbit configuration file is empty.');
  assert(parseYAML, 'YAML parser not available. Install "yaml" or "js-yaml" as a devDependency.');
  const cfg = parseYAML(raw);
  assert(cfg && typeof cfg === 'object', 'Parsed YAML should be an object.');
  return { cfg, cfgPath };
}

function arrayIncludesAll(arr, expected, what) {
  assert(Array.isArray(arr), `${what} must be an array`);
  for (const item of expected) {
    assert(
      arr.includes(item),
      `${what} is missing required entry: ${item}`
    );
  }
}

function objectHasAllTrue(obj, keys, what) {
  assert(obj && typeof obj === 'object', `${what} must be an object`);
  for (const k of keys) {
    assert.strictEqual(
      obj[k],
      true,
      `${what}.${k} must be true`
    );
  }
}

function looksLikeGlob(p) {
  return /[*?]/.test(p);
}

function allMatchGlobFormat(patterns) {
  return patterns.every(p => {
    if (typeof p !== 'string') return false;
    if (!p.startsWith('**/*.')) return false;
    const ext = p.slice(4);
    return ext.length > 0 && /^[A-Za-z0-9_]+$/.test(ext);
  });
}

describe('CodeRabbit YAML configuration', function () {
  if (!parseYAML) {
    it.skip('YAML parser not available; install "yaml" or "js-yaml" to run config validation tests', () => {});
    return;
  }

  it('exists, is readable, and parses into an object', function () {
    const { cfg, cfgPath } = loadConfig();
    assert(fs.existsSync(cfgPath), 'Config path should exist');
    assert(fs.statSync(cfgPath).isFile(), 'Config path should be a file');
    assert.strictEqual(typeof cfg, 'object');
  });

  describe('setup', function () {
    it('has setup.enabled = true', function () {
      const { cfg } = loadConfig();
      assert(cfg.setup, 'setup section missing');
      assert.strictEqual(cfg.setup.enabled, true, 'setup.enabled must be true');
    });
  });

  describe('code_analysis', function () {
    it('defines include_paths and exclude_paths with expected entries', function () {
      const { cfg } = loadConfig();
      assert(cfg.code_analysis, 'code_analysis section missing');

      const include = cfg.code_analysis.include_paths;
      arrayIncludesAll(include, ['**/*'], 'code_analysis.include_paths');

      const excludeExpected = [
        '**/node_modules/**',
        '**/dist/**',
        '**/build/**',
        '**/.git/**',
        '**/.github/**',
        '**/.vscode/**',
        '**/*.min.js',
        '**/*.min.css'
      ];
      const exclude = cfg.code_analysis.exclude_paths;
      arrayIncludesAll(exclude, excludeExpected, 'code_analysis.exclude_paths');
    });

    it('uses glob-like patterns for include/exclude paths', function () {
      const { cfg } = loadConfig();
      const include = cfg.code_analysis.include_paths || [];
      const exclude = cfg.code_analysis.exclude_paths || [];
      const all = [...include, ...exclude];
      assert(all.length > 0, 'No include/exclude patterns found');
      for (const p of all) {
        assert(looksLikeGlob(p), `Pattern "${p}" should contain glob wildcards`);
      }
    });

    it('exclude_paths has no duplicate entries', function () {
      const { cfg } = loadConfig();
      const exclude = cfg.code_analysis.exclude_paths || [];
      const dups = exclude.filter((v, i, a) => a.indexOf(v) !== i);
      assert.strictEqual(dups.length, 0, `Duplicate exclude_paths found: ${dups.join(', ')}`);
    });
  });

  describe('review', function () {
    it('enables auto_review', function () {
      const { cfg } = loadConfig();
      assert(cfg.review, 'review section missing');
      assert.strictEqual(cfg.review.auto_review, true, 'review.auto_review must be true');
    });

    it('quality flags are all enabled', function () {
      const { cfg } = loadConfig();
      const q = cfg.review && cfg.review.quality;
      const qualityFlags = [
        'security',
        'security_vulnerabilities',
        'performance',
        'performance_bottlenecks',
        'complexity',
        'maintainability',
        'duplication',
        'test_coverage',
        'test_quality',
        'style',
        'documentation',
        'bugs',
        'potential_bugs'
      ];
      objectHasAllTrue(q, qualityFlags, 'review.quality');
    });

    it('behavior flags are all enabled', function () {
      const { cfg } = loadConfig();
      const b = cfg.review && cfg.review.behavior;
      const behaviorFlags = [
        'suggest_changes',
        'comments',
        'request_changes',
        'emoji_reactions',
        'label_prs'
      ];
      objectHasAllTrue(b, behaviorFlags, 'review.behavior');
    });
  });

  describe('detailed_analysis', function () {
    it('covers the expected file patterns', function () {
      const { cfg } = loadConfig();
      assert(cfg.detailed_analysis, 'detailed_analysis section missing');
      const patterns = cfg.detailed_analysis.file_patterns;
      const expected = [
        '**/*.ts',
        '**/*.tsx',
        '**/*.js',
        '**/*.jsx',
        '**/*.py',
        '**/*.go',
        '**/*.java',
        '**/*.cs',
        '**/*.rb',
        '**/*.php',
        '**/*.scala',
        '**/*.swift',
        '**/*.kt',
        '**/*.rs'
      ];
      arrayIncludesAll(patterns, expected, 'detailed_analysis.file_patterns');
      assert(
        allMatchGlobFormat(expected),
        'All expected patterns should follow the format **/*.ext'
      );
    });
  });

  describe('custom_rules', function () {
    it('enables language-specific analysis flags', function () {
      const { cfg } = loadConfig();
      assert(cfg.custom_rules, 'custom_rules section missing');
      const langFlags = [
        'typescript',
        'javascript',
        'python',
        'go',
        'java',
        'csharp',
        'ruby',
        'php',
        'scala',
        'swift',
        'kotlin',
        'rust'
      ];
      objectHasAllTrue(cfg.custom_rules, langFlags, 'custom_rules');
    });
  });
});