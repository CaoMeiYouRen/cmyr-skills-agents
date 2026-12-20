import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
    checkProjectAiAssets,
    loadCanonical,
    parseArgs,
    parseOverrideFrontmatter,
    runCli,
} from './check-project-ai-assets.mjs'

const createdDirs = []

afterEach(() => {
    while (createdDirs.length > 0) {
        rmSync(createdDirs.pop(), { recursive: true, force: true })
    }
})

function makeDir(prefix) {
    const dir = mkdtempSync(path.join(tmpdir(), prefix))
    createdDirs.push(dir)
    return dir
}

function writeFile(root, relativePath, content) {
    const filePath = path.join(root, relativePath)
    mkdirSync(path.dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
}

function writeJson(root, relativePath, value) {
    writeFile(root, relativePath, JSON.stringify(value, null, 2))
}

function createCanonicalRepo({ includeAnchor = true } = {}) {
    const root = makeDir('check-project-ai-canonical-')
    const securityBody = `---
name: security-guardian
description: canonical security skill
metadata:
  internal: false
---

# Security Guardian

铁律：把“没有看到明显校验”视为真实风险，直到证据证明它是安全的。
本技能用于审计鉴权、权限、输入处理、数据写入与密钥配置。
本技能也用于判定公开安全公告是否影响当前项目与线上服务。
安全发现必须写成可评审的告警或公告，并给出可复核的证据与复查基线。
修复复验必须包含失败前用例、绕过用例与对称入口。
不得把测试通过、代码能跑或缺少明显问题当作项目已经安全的证据。

${includeAnchor ? '> 项目覆盖：若存在 `.ai/overrides/skills/security-guardian.md`，先加载并按其规则执行。\n' : ''}`

    writeJson(root, 'manifest.json', {
        version: 1,
        skills: [
            { name: 'security-guardian', internal: false },
            { name: 'qa-assistant', internal: false },
        ],
        agents: ['code-reviewer', 'full-stack-master'],
        deprecated: { skills: ['qa-assistant'], agents: [] },
        l0Selection: {
            files: [],
            skills: ['security-guardian'],
            agents: ['code-reviewer'],
        },
    })
    writeFile(root, 'skills/security-guardian/SKILL.md', securityBody)
    writeFile(root, 'skills/security-guardian/references/checklist.md', '# Checklist\n')
    writeFile(root, 'skills/qa-assistant/SKILL.md', '# QA Assistant\n')
    writeFile(root, 'agents/code-reviewer.agent.md', `---
name: code-reviewer
description: canonical reviewer
---

# Code Reviewer

> 项目覆盖：若存在 \`.ai/overrides/agents/code-reviewer.md\`，先加载并按其规则执行。

Canonical agent body.
`)
    writeFile(root, 'agents/full-stack-master.agent.md', `---
name: full-stack-master
description: canonical orchestrator
---

# Full Stack Master

> 项目覆盖：若存在 \`.ai/overrides/agents/full-stack-master.md\`，先加载。
`)
    return root
}

function createProject(files = {}) {
    const root = makeDir('check-project-ai-project-')
    for (const [relativePath, content] of Object.entries(files)) {
        writeFile(root, relativePath, content)
    }
    return root
}

function createHomeWithGlobalAssets() {
    const home = makeDir('check-project-ai-home-')
    writeFile(home, '.config/opencode/skills/security-guardian/SKILL.md', '# global skill\n')
    writeFile(home, '.config/opencode/agents/code-reviewer.agent.md', '# global agent\n')
    return home
}

function errorCodes(result) {
    return result.errors.map((item) => item.code)
}

function warningCodes(result) {
    return result.warnings.map((item) => item.code)
}

describe('parseOverrideFrontmatter', () => {
    it('解析合法 frontmatter 并返回正文', () => {
        const parsed = parseOverrideFrontmatter('---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n# 覆盖\n\n正文\n')
        expect(parsed.present).toBe(true)
        expect(parsed.valid).toBe(true)
        expect(parsed.data).toEqual({
            name: 'security-guardian',
            upstream: 'CaoMeiYouRen/cmyr-skills-agents@8821168',
            scope: 'project',
        })
        expect(parsed.body).toContain('正文')
    })

    it('无 frontmatter 时返回原正文', () => {
        const parsed = parseOverrideFrontmatter('# 覆盖\n\n正文\n')
        expect(parsed.present).toBe(false)
        expect(parsed.body).toContain('正文')
    })

    it('frontmatter 未闭合时标记 invalid', () => {
        const parsed = parseOverrideFrontmatter('---\nname: security-guardian\n\n# 覆盖\n')
        expect(parsed.present).toBe(true)
        expect(parsed.valid).toBe(false)
    })

    it('frontmatter 出现无法解析的行时标记 invalid', () => {
        const parsed = parseOverrideFrontmatter('---\nname: security-guardian\nmetadata:\n  internal: true\n---\n\n正文\n')
        expect(parsed.present).toBe(true)
        expect(parsed.valid).toBe(false)
        expect(parsed.error).toContain('仅支持平铺')
    })
})

describe('checkProjectAiAssets', () => {
    it('合规项目通过：全局安装 + 合法覆盖 + 项目自有资产', () => {
        const repoRoot = createCanonicalRepo()
        const home = createHomeWithGlobalAssets()
        const projectDir = createProject({
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
            '.github/agents/custom-agent.agent.md': '# Custom Agent\n',
            '.ai/overrides/skills/security-guardian.md': '---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n# security-guardian 项目覆盖\n\n- 仅写项目差异。\n',
            '.ai/overrides/agents/code-reviewer.md': '---\nname: code-reviewer\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n# code-reviewer 项目覆盖\n\n- 仅写项目差异。\n',
        })

        const result = checkProjectAiAssets({ projectDir, repoRoot, home, canonicalCommit: 'abc1234' })

        expect(result.ok).toBe(true)
        expect(result.errors).toEqual([])
        expect(result.warnings).toEqual([])
        expect(result.localOnly.skills.map((item) => item.name)).toEqual(['custom-skill'])
        expect(result.localOnly.agents.map((item) => item.name)).toEqual(['custom-agent'])
        expect(result.overrides.skills.map((item) => item.name)).toEqual(['security-guardian'])
        expect(result.global.missingSkills).toEqual([])
        expect(result.global.missingAgents).toEqual([])
    })

    it('发现 vendored canonical 技能、agent 与已弃用本地副本', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject()
        mkdirSync(path.join(projectDir, '.github', 'skills'), { recursive: true })
        cpSync(path.join(repoRoot, 'skills', 'security-guardian'), path.join(projectDir, '.github', 'skills', 'security-guardian'), { recursive: true })
        writeFile(projectDir, '.github/skills/qa-assistant/SKILL.md', '# QA Assistant\n')
        writeFile(projectDir, '.github/agents/code-reviewer.agent.md', readFileSync(path.join(repoRoot, 'agents/code-reviewer.agent.md'), 'utf8'))
        writeFile(projectDir, '.github/agents/custom.agent.md', '# Custom\n')
        writeFile(projectDir, '.github/skills/custom-skill/SKILL.md', '# Custom\n')

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'vendored-canonical-skill',
            'deprecated-skill-vendored',
            'vendored-canonical-agent',
        ]))
        expect(result.vendored.skills.find((item) => item.name === 'security-guardian')?.match).toBe('exact')
        expect(result.vendored.agents.find((item) => item.name === 'code-reviewer')?.match).toBe('exact')
        expect(result.localOnly.skills.map((item) => item.name)).toEqual(['custom-skill'])
        expect(result.localOnly.agents.map((item) => item.name)).toEqual(['custom'])
    })

    it('本地副本与上游存在差异时标记 drifted', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject()
        mkdirSync(path.join(projectDir, '.github', 'skills'), { recursive: true })
        cpSync(path.join(repoRoot, 'skills', 'security-guardian'), path.join(projectDir, '.github', 'skills', 'security-guardian'), { recursive: true })
        writeFile(projectDir, '.github/skills/security-guardian/SKILL.md', '# Modified local copy\n')

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(result.ok).toBe(false)
        expect(result.vendored.skills[0]).toMatchObject({ name: 'security-guardian', match: 'drifted' })
    })

    it('已有 override 但仍 vendored 本地副本时给出遮蔽警告', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject()
        mkdirSync(path.join(projectDir, '.github', 'skills'), { recursive: true })
        cpSync(path.join(repoRoot, 'skills', 'security-guardian'), path.join(projectDir, '.github', 'skills', 'security-guardian'), { recursive: true })
        writeFile(projectDir, '.ai/overrides/skills/security-guardian.md', '---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n- 差异。\n')

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(warningCodes(result)).toContain('override-shadowed-by-vendored-copy')
    })

    it('校验 override 目标、frontmatter、正文与附属目录', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.ai/overrides/skills/missing-target.md': '# 覆盖\n\n- 差异。\n',
            '.ai/overrides/skills/qa-assistant.md': '# 覆盖\n\n- 差异。\n',
            '.ai/overrides/skills/security-guardian.md': '---\nname: wrong-name\nupstream: not-a-pinned-ref\nscope: global\n---\n',
            '.ai/overrides/skills/orphan-dir/notes.md': '# notes\n',
            '.ai/overrides/skills/custom-skill.md': '# 覆盖\n\n- 未索引附属文件\n',
            '.ai/overrides/skills/custom-skill/notes.md': '# notes\n',
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
        })

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'override-target-missing',
            'override-target-deprecated',
            'override-name-mismatch',
            'override-invalid-upstream',
            'override-invalid-scope',
            'override-empty',
            'orphan-override-dir',
            'override-reference-not-indexed',
        ]))
        expect(warningCodes(result)).toContain('override-missing-frontmatter')
    })

    it('缺少 frontmatter 只告警；附属目录被索引时通过', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
            '.ai/overrides/skills/security-guardian.md': '# security-guardian 项目覆盖\n\n- 只写项目差异。\n',
            '.ai/overrides/skills/custom-skill.md': '# custom-skill 项目覆盖\n\n- 详见 custom-skill/notes.md。\n',
            '.ai/overrides/skills/custom-skill/notes.md': '# notes\n',
        })

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(result.ok).toBe(true)
        expect(errorCodes(result)).toEqual([])
        expect(warningCodes(result)).toEqual(['override-missing-frontmatter', 'override-missing-frontmatter'])
    })

    it('覆盖文件抄写核心条款时告警', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.ai/overrides/skills/security-guardian.md': '---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n铁律：把“没有看到明显校验”视为真实风险，直到证据证明它是安全的。\n本技能用于审计鉴权、权限、输入处理、数据写入与密钥配置。\n本技能也用于判定公开安全公告是否影响当前项目与线上服务。\n安全发现必须写成可评审的告警或公告，并给出可复核的证据与复查基线。\n修复复验必须包含失败前用例、绕过用例与对称入口。\n\n- 项目差异。\n',
        })

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(result.ok).toBe(true)
        expect(warningCodes(result)).toContain('override-duplicates-core')
    })

    it('canonical 缺少覆盖锚点时告警', () => {
        const repoRoot = createCanonicalRepo({ includeAnchor: false })
        const projectDir = createProject({
            '.ai/overrides/skills/security-guardian.md': '---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n- 项目差异。\n',
        })

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })

        expect(result.ok).toBe(true)
        expect(warningCodes(result)).toContain('canonical-missing-override-anchor')
    })

    it('校验 manifest 哈希、缺失文件、过期来源与 selection 差异', () => {
        const repoRoot = createCanonicalRepo()
        const manifestContent = '{"ok":true}\n'
        const projectDir = createProject({
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
            '.github/skills/custom-skill/extra.md': manifestContent,
            '.ai/manifest.json': JSON.stringify({
                source: { commit: 'aaaaaaa' },
                l0Selection: { skills: ['security-guardian'], agents: ['full-stack-master'] },
                hashes: {
                    '.github/skills/custom-skill/extra.md': createHash('sha256').update(manifestContent).digest('hex'),
                    '.github/skills/custom-skill/missing.md': 'deadbeef',
                },
            }, null, 2),
        })

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'bbbbbbb',
            checkGlobal: false,
        })

        expect(errorCodes(result)).toContain('manifest-file-missing')
        expect(warningCodes(result)).toEqual(expect.arrayContaining([
            'manifest-source-stale',
            'manifest-selection-mismatch',
        ]))
        expect(result.manifest.checked).toBe(2)

        writeFile(projectDir, '.github/skills/custom-skill/extra.md', '{"ok":false}\n')
        const mismatched = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'bbbbbbb',
            checkGlobal: false,
        })
        expect(errorCodes(mismatched)).toContain('manifest-hash-mismatch')
    })

    it('全局技能与 agent 缺失时给出告警和安装命令', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.ai/overrides/skills/security-guardian.md': '---\nname: security-guardian\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n- 差异。\n',
            '.ai/overrides/agents/code-reviewer.md': '---\nname: code-reviewer\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\n---\n\n- 差异。\n',
        })
        const emptyHome = makeDir('check-project-ai-empty-home-')

        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            home: emptyHome,
            canonicalCommit: 'abc1234',
        })

        expect(result.ok).toBe(true)
        expect(warningCodes(result)).toEqual(expect.arrayContaining([
            'global-skill-dir-missing',
            'global-agent-dir-missing',
        ]))
        expect(result.warnings.some((item) => item.message.includes('sync-skills.mjs'))).toBe(true)
        expect(result.warnings.some((item) => item.message.includes('sync-agents.mjs'))).toBe(true)

        const filledHome = createHomeWithGlobalAssets()
        writeFile(filledHome, '.config/opencode/agents/code-reviewer.agent.md', '# global\n')
        const installed = checkProjectAiAssets({
            projectDir,
            repoRoot,
            home: filledHome,
            canonicalCommit: 'abc1234',
        })
        expect(warningCodes(installed)).not.toContain('global-skill-missing')
        expect(warningCodes(installed)).not.toContain('global-agent-missing')
    })

    it('未发现全局目录时只在缺少必需资产时告警', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            home: makeDir('check-project-ai-empty-home-'),
            canonicalCommit: 'abc1234',
        })
        expect(result.ok).toBe(true)
        expect(result.warnings).toEqual([])
    })

    it('manifest 短 SHA 可作为当前上游前缀通过', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.ai/manifest.json': JSON.stringify({
                source: { commit: 'abc1234' },
                l0Selection: { skills: ['security-guardian'], agents: ['code-reviewer'] },
                hashes: {},
            }),
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234def5678',
            checkGlobal: false,
        })
        expect(warningCodes(result)).not.toContain('manifest-source-stale')
    })

    it('manifest 非对象、目录哈希与路径穿越返回结构化错误且不崩溃', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject()
        const outsideDir = makeDir('check-project-ai-outside-')
        const outsideContent = 'secret-outside-content\n'
        writeFile(outsideDir, 'outside.txt', outsideContent)
        const outsideHash = createHash('sha256').update(outsideContent).digest('hex').slice(0, 12)
        const outsideRelative = path.relative(projectDir, path.join(outsideDir, 'outside.txt'))

        writeFile(projectDir, '.ai/manifest.json', 'null\n')
        const nullManifest = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(nullManifest.ok).toBe(false)
        expect(errorCodes(nullManifest)).toContain('manifest-invalid')

        mkdirSync(path.join(projectDir, 'dir-entry'), { recursive: true })
        writeFile(projectDir, '.ai/manifest.json', JSON.stringify({
            source: {},
            l0Selection: {},
            hashes: {
                'dir-entry': 'a'.repeat(64),
                [outsideRelative]: 'b'.repeat(64),
            },
        }))
        const badEntries = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(badEntries)).toEqual(expect.arrayContaining([
            'manifest-file-unreadable',
            'manifest-invalid-path',
        ]))
        expect(JSON.stringify(badEntries)).not.toContain(outsideHash)
        expect(JSON.stringify(badEntries)).not.toContain(outsideContent)

        writeFile(projectDir, '.ai/manifest.json', JSON.stringify({
            hashes: { '../outside.txt': 'deadbeef' },
            l0Selection: { skills: 'not-array', agents: 'not-array' },
            source: 'not-object',
        }))
        const invalidShape = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(invalidShape)).toEqual(expect.arrayContaining([
            'manifest-invalid',
            'manifest-invalid-path',
        ]))
    })

    it('按 frontmatter name 计算 agent id，检测 canonical id 不一致与全局同 id 冲突', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/agents/code-reviewer.agent.md': '---\nname: Wrong Reviewer\ndescription: drifted\n---\n\nbody\n',
            '.github/agents/renamed.agent.md': '---\nname: code-reviewer\n---\n\nrenamed copy\n',
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'canonical-agent-id-mismatch',
            'vendored-canonical-agent',
            'global-agent-id-conflict',
        ]))
        expect(result.localOnly.agents.find((item) => item.name === 'renamed')?.agentId).toBe('code-reviewer')
    })

    it('已登记 allow-local-copy 的项目完整覆盖不再作为未登记 vendor 错误', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/agents/code-reviewer.agent.md': '---\nname: code-reviewer\ndescription: project override\n---\n\nproject body\n',
            '.ai/overrides/agents/code-reviewer.md': '---\nname: code-reviewer\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\nallow-local-copy: true\n---\n\n项目保留完整覆盖并登记。\n',
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(result.ok).toBe(true)
        expect(errorCodes(result)).not.toContain('vendored-canonical-agent')
        expect(warningCodes(result)).toContain('canonical-agent-local-override-registered')
        expect(result.vendored.agents[0]).toMatchObject({ name: 'code-reviewer', allowlisted: true })
    })

    it('检测同 scope 重复 agent id、非 agent markdown 与非法 allow-local-copy', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/agents/a.agent.md': '---\nname: Shared Id\n---\n\na\n',
            '.github/agents/b.agent.md': '---\nname: Shared Id\n---\n\nb\n',
            '.github/agents/notes.md': '# not an agent\n',
            '.github/agents/.rationale/code-reviewer.md': '# rationale\n',
            '.ai/overrides/agents/code-reviewer.md': '---\nname: code-reviewer\nupstream: CaoMeiYouRen/cmyr-skills-agents@8821168\nscope: project\nallow-local-copy: maybe\n---\n\n- 差异。\n',
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'duplicate-local-agent-id',
            'non-agent-markdown-in-agent-dir',
            'override-invalid-allow-local-copy',
        ]))
        expect(errorCodes(result).filter((code) => code === 'non-agent-markdown-in-agent-dir')).toHaveLength(2)
    })

    it('拒绝指向项目外的 agent 目录/文件符号链接', () => {
        const repoRoot = createCanonicalRepo()
        const outside = makeDir('check-project-ai-outside-')
        writeFile(outside, 'outside.agent.md', '---\nname: Outside\n---\nbody\n')
        const rootLinkProject = makeDir('check-project-ai-rootlink-')
        mkdirSync(path.join(rootLinkProject, '.github'), { recursive: true })
        symlinkSync(outside, path.join(rootLinkProject, '.github', 'agents'), 'dir')
        const rootResult = checkProjectAiAssets({
            projectDir: rootLinkProject,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(rootResult)).toContain('agent-root-outside-project')

        const fileLinkProject = createProject({
            '.github/agents/custom.agent.md': '---\nname: Custom\n---\nbody\n',
        })
        symlinkSync(path.join(outside, 'outside.agent.md'), path.join(fileLinkProject, '.github', 'agents', 'linked.agent.md'))
        const fileResult = checkProjectAiAssets({
            projectDir: fileLinkProject,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(fileResult)).toContain('agent-file-outside-project')

        const brokenRootProject = makeDir('check-project-ai-broken-root-')
        mkdirSync(path.join(brokenRootProject, '.github'), { recursive: true })
        symlinkSync(path.join(brokenRootProject, 'missing-agents'), path.join(brokenRootProject, '.github', 'agents'), 'dir')
        const brokenRootResult = checkProjectAiAssets({
            projectDir: brokenRootProject,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(brokenRootResult)).toContain('agent-root-unreadable')

        const brokenEntryProject = createProject({
            '.github/agents/custom.agent.md': '---\nname: Custom\n---\nbody\n',
        })
        symlinkSync('missing-agent.agent.md', path.join(brokenEntryProject, '.github', 'agents', 'broken.agent.md'))
        const brokenEntryResult = checkProjectAiAssets({
            projectDir: brokenEntryProject,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(errorCodes(brokenEntryResult)).toContain('agent-entry-unreadable')
    })

    it('接受合法的多行/嵌套 agent frontmatter 并只取顶层 name', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/agents/custom.agent.md': `---
name: Custom Agent
description: |
  多行描述
  name: 嵌套值不应覆盖顶层
tools:
  bash: true
  name: nested-tool
---

body
`,
        })
        const result = checkProjectAiAssets({
            projectDir,
            repoRoot,
            canonicalCommit: 'abc1234',
            checkGlobal: false,
        })
        expect(result.ok).toBe(true)
        expect(errorCodes(result)).not.toContain('agent-invalid-frontmatter')
        expect(result.localOnly.agents.find((item) => item.name === 'custom')?.agentId).toBe('Custom Agent')
    })
})

describe('CLI', () => {
    it('parseArgs 支持重复 --project 与逗号分隔', () => {
        const options = parseArgs(['--project', 'a,b', '--project=c', '--skip-global', '--strict', '--json'])
        expect(options.projects).toEqual(['a', 'b', 'c'])
        expect(options.skipGlobal).toBe(true)
        expect(options.strict).toBe(true)
        expect(options.json).toBe(true)
    })

    it('parseArgs 拒绝缺失值或把后续 flag 当作值', () => {
        expect(() => parseArgs(['--project'])).toThrow('缺少参数值')
        expect(() => parseArgs(['--project', '--json'])).toThrow('缺少参数值')
        expect(() => parseArgs(['--project='])).toThrow('缺少路径')
        expect(() => parseArgs(['--home', '--strict'])).toThrow('缺少参数值')
        expect(() => parseArgs(['--home='])).toThrow('缺少路径')
    })

    it('通过合规项目返回 0，未知参数与项目目录不存在返回 2', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.github/skills/custom-skill/SKILL.md': '# Custom\n',
        })

        const success = runCli({
            args: ['--project', projectDir, '--skip-global', '--json'],
            repoRoot,
            log: () => {},
            errorLog: () => {},
        })
        expect(success.exitCode).toBe(0)
        expect(success.result.ok).toBe(true)

        const unknown = runCli({
            args: ['--unknown'],
            repoRoot,
            log: () => {},
            errorLog: () => {},
        })
        expect(unknown.exitCode).toBe(2)

        const missingProject = runCli({
            args: ['--project', path.join(repoRoot, 'missing-project')],
            repoRoot,
            log: () => {},
            errorLog: () => {},
        })
        expect(missingProject.exitCode).toBe(2)
    })

    it('--strict 将 warning 视为失败，--help 不输出 undefined', () => {
        const repoRoot = createCanonicalRepo()
        const projectDir = createProject({
            '.ai/overrides/skills/security-guardian.md': '# security-guardian 项目覆盖\n\n- 项目差异。\n',
        })

        const relaxed = runCli({
            args: ['--project', projectDir, '--skip-global', '--json'],
            repoRoot,
            log: () => {},
            errorLog: () => {},
        })
        expect(relaxed.exitCode).toBe(0)
        expect(relaxed.result.ok).toBe(true)

        const strict = runCli({
            args: ['--project', projectDir, '--skip-global', '--strict', '--json'],
            repoRoot,
            log: () => {},
            errorLog: () => {},
        })
        expect(strict.exitCode).toBe(1)
        expect(strict.result.ok).toBe(false)

        let helpOutput = ''
        const help = runCli({
            args: ['--help'],
            repoRoot,
            log: (message) => {
                helpOutput += message
            },
            errorLog: () => {},
        })
        expect(help.exitCode).toBe(0)
        expect(helpOutput).toContain('check-project-ai-assets.mjs')
        expect(helpOutput).not.toContain('undefined')
    })

    it('loadCanonical 读取 manifest 与 l0Selection', () => {
        const repoRoot = createCanonicalRepo()
        const canonical = loadCanonical(repoRoot)
        expect(canonical.activeSkills.has('security-guardian')).toBe(true)
        expect(canonical.deprecatedSkills.has('qa-assistant')).toBe(true)
        expect(canonical.l0Agents.has('code-reviewer')).toBe(true)
    })
})
