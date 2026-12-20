import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
    collectSourceAgents,
    diffAgentFile,
    discoverGlobalAgentDirs,
    getGlobalAgentDirs,
    parseAgentFrontmatter,
    parseArgs,
    resolveTargets,
    runSyncAgents,
    syncAgent,
} from './sync-agents.mjs'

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

function writeAgent(dir, name, content) {
    mkdirSync(dir, { recursive: true })
    const filePath = path.join(dir, `${name}.agent.md`)
    writeFileSync(filePath, content)
    return filePath
}

function createSource() {
    const root = makeDir('sync-agents-source-')
    writeAgent(root, 'code-reviewer', '# Code Reviewer\n')
    writeAgent(root, 'ui-validator', '# UI Validator\n')
    writeFileSync(path.join(root, 'README.md'), '# ignored\n')
    writeFileSync(path.join(root, '.rationale-placeholder'), 'ignored\n')
    mkdirSync(path.join(root, '.rationale'), { recursive: true })
    writeFileSync(path.join(root, '.rationale', 'code-reviewer.md'), '# rationale\n')
    return root
}

describe('collectSourceAgents', () => {
    it('只收集 agent.md 并按名称过滤', () => {
        const sourceDir = createSource()
        expect(collectSourceAgents(sourceDir).map((item) => item.name)).toEqual(['code-reviewer', 'ui-validator'])
        expect(collectSourceAgents(sourceDir, ['ui-validator']).map((item) => item.name)).toEqual(['ui-validator'])
        expect(() => collectSourceAgents(sourceDir, ['missing'])).toThrow('agent 不存在: missing')
    })

    it('默认排除已弃用 agent，显式过滤时报错', () => {
        const sourceDir = createSource()
        expect(collectSourceAgents(sourceDir, [], { deprecated: ['ui-validator'] }).map((item) => item.name)).toEqual(['code-reviewer'])
        expect(() => collectSourceAgents(sourceDir, ['ui-validator'], { deprecated: ['ui-validator'] })).toThrow('agent 已弃用，不能分发: ui-validator')
    })

    it('忽略 .rationale，按 frontmatter name 计算 agent id 并检测重复 id', () => {
        const sourceDir = makeDir('sync-agents-source-id-')
        writeAgent(sourceDir, 'code-reviewer', '---\nname: Code Reviewer (代码审查者与安全审计员)\ndescription: x\n---\n\n# body\n')
        writeAgent(sourceDir, 'ui-validator', '---\nname: UI Validator (UI 设计质量审查专家)\n---\n\n# body\n')
        mkdirSync(path.join(sourceDir, '.rationale'), { recursive: true })
        writeFileSync(path.join(sourceDir, '.rationale', 'code-reviewer.md'), '# ignored\n')
        const agents = collectSourceAgents(sourceDir)
        expect(agents.map((item) => item.name)).toEqual(['code-reviewer', 'ui-validator'])
        expect(agents.map((item) => item.agentId)).toEqual([
            'Code Reviewer (代码审查者与安全审计员)',
            'UI Validator (UI 设计质量审查专家)',
        ])
        expect(collectSourceAgents(sourceDir, ['UI Validator (UI 设计质量审查专家)']).map((item) => item.name)).toEqual(['ui-validator'])

        writeAgent(sourceDir, 'duplicate', '---\nname: UI Validator (UI 设计质量审查专家)\n---\n')
        expect(() => collectSourceAgents(sourceDir)).toThrow('agent id 重复')
    })

    it('解析 agent frontmatter（缺失时 fallback id 保留 .agent 后缀）', () => {
        expect(parseAgentFrontmatter('---\nname: Demo\n---\n\nbody').data.name).toBe('Demo')
        expect(parseAgentFrontmatter('# no frontmatter').present).toBe(false)
        const multiline = parseAgentFrontmatter('---\nname: Demo\ndescription: |\n  line\n  name: nested\ntools:\n  name: nested-tool\n---\n\nbody')
        expect(multiline.valid).toBe(true)
        expect(multiline.data.name).toBe('Demo')
        const sourceDir = makeDir('sync-agents-source-noname-')
        writeAgent(sourceDir, 'foo', '# no name\n')
        expect(collectSourceAgents(sourceDir)[0].agentId).toBe('foo.agent')
    })
})

describe('diffAgentFile 与 syncAgent', () => {
    it('区分缺失、一致与内容不同', () => {
        const sourceDir = createSource()
        const targetDir = makeDir('sync-agents-target-')
        const sourceFile = path.join(sourceDir, 'code-reviewer.agent.md')
        const targetFile = path.join(targetDir, 'code-reviewer.agent.md')

        expect(diffAgentFile(sourceFile, targetFile).status).toBe('missing')
        writeFileSync(targetFile, '# Code Reviewer\n')
        expect(diffAgentFile(sourceFile, targetFile).status).toBe('ok')
        writeFileSync(targetFile, '# Code Reviewer v2\n')
        expect(diffAgentFile(sourceFile, targetFile).status).toBe('outdated')
    })

    it('dry-run 不写文件，正式同步复制内容', () => {
        const sourceDir = createSource()
        const targetDir = makeDir('sync-agents-target-')
        const agent = collectSourceAgents(sourceDir, ['code-reviewer'])[0]

        const preview = syncAgent(agent, targetDir, { dryRun: true })
        expect(preview.status).toBe('would-sync')
        expect(existsSync(path.join(targetDir, 'code-reviewer.agent.md'))).toBe(false)

        const synced = syncAgent(agent, targetDir, { dryRun: false })
        expect(synced.status).toBe('synced')
        expect(readFileSync(path.join(targetDir, 'code-reviewer.agent.md'), 'utf8')).toBe('# Code Reviewer\n')

        const skipped = syncAgent(agent, targetDir, { dryRun: false })
        expect(skipped.status).toBe('skipped')
    })
})

describe('全局目录发现与同步', () => {
    it('只自动考虑 OpenCode 全局目录与共享 hub，并忽略 .claude/agents', () => {
        const home = makeDir('sync-agents-home-')
        expect(getGlobalAgentDirs(home)).toEqual([
            { label: 'OpenCode', path: path.join(home, '.config', 'opencode', 'agents') },
            { label: 'Shared hub', path: path.join(home, '.copilot', 'agents') },
        ])
        expect(discoverGlobalAgentDirs(home)).toEqual([])

        mkdirSync(path.join(home, '.claude', 'agents'), { recursive: true })
        expect(discoverGlobalAgentDirs(home)).toEqual([])

        mkdirSync(path.join(home, '.config', 'opencode', 'agents'), { recursive: true })
        expect(discoverGlobalAgentDirs(home).map((item) => item.path)).toEqual([
            path.join(home, '.config', 'opencode', 'agents'),
        ])
        expect(resolveTargets({ targets: [], allTargets: true }, home).map((item) => item.path)).toEqual([
            path.join(home, '.config', 'opencode', 'agents'),
        ])
    })

    it('OpenCode 目录为指向共享 hub 的 symlink 时按 realpath 去重', () => {
        const home = makeDir('sync-agents-home-link-')
        const hub = path.join(home, '.copilot', 'agents')
        mkdirSync(hub, { recursive: true })
        mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true })
        symlinkSync(hub, path.join(home, '.config', 'opencode', 'agents'), 'dir')
        const discovered = discoverGlobalAgentDirs(home)
        expect(discovered).toHaveLength(1)
        expect(discovered[0].path).toBe(path.join(home, '.config', 'opencode', 'agents'))
        expect(discovered[0].realPath).toBe(hub)
    })

    it('runSyncAgents 同步到所有已存在目标并修正内容漂移', () => {
        const sourceDir = createSource()
        const home = makeDir('sync-agents-home-')
        const opencodeDir = path.join(home, '.config', 'opencode', 'agents')
        const copilotDir = path.join(home, '.copilot', 'agents')
        mkdirSync(opencodeDir, { recursive: true })
        mkdirSync(copilotDir, { recursive: true })
        writeFileSync(path.join(opencodeDir, 'code-reviewer.agent.md'), '# stale\n')

        const result = runSyncAgents({
            args: ['--all-targets'],
            sourceDir,
            home,
            log: () => {},
        })

        expect(result.exitCode).toBe(0)
        expect(readFileSync(path.join(opencodeDir, 'code-reviewer.agent.md'), 'utf8')).toBe('# Code Reviewer\n')
        expect(readFileSync(path.join(copilotDir, 'ui-validator.agent.md'), 'utf8')).toBe('# UI Validator\n')
        expect(result.results.filter((item) => item.status === 'synced')).toHaveLength(4)
    })

    it('未发现全局目录、缺失目标或未知参数时返回非零退出码', () => {
        const sourceDir = createSource()
        const emptyHome = makeDir('sync-agents-empty-home-')

        expect(runSyncAgents({
            args: [],
            sourceDir,
            home: emptyHome,
            log: () => {},
        }).exitCode).toBe(1)

        expect(runSyncAgents({
            args: ['--unknown'],
            sourceDir,
            home: emptyHome,
            log: () => {},
        }).exitCode).toBe(2)

        expect(runSyncAgents({
            args: ['--target', path.join(emptyHome, 'missing')],
            sourceDir,
            home: emptyHome,
            log: () => {},
        }).exitCode).toBe(1)
    })

    it('支持 --target / --dry-run / --force 与 deprecatedAgents 过滤', () => {
        const sourceDir = createSource()
        const targetDir = makeDir('sync-agents-target-')

        const preview = runSyncAgents({
            args: ['--target', targetDir, '--dry-run'],
            sourceDir,
            log: () => {},
        })
        expect(preview.exitCode).toBe(0)
        expect(preview.results.every((item) => item.status === 'would-sync')).toBe(true)
        expect(existsSync(path.join(targetDir, 'code-reviewer.agent.md'))).toBe(false)

        const filtered = runSyncAgents({
            args: ['--target', targetDir],
            sourceDir,
            deprecatedAgents: ['ui-validator'],
            log: () => {},
        })
        expect(filtered.exitCode).toBe(0)
        expect(existsSync(path.join(targetDir, 'code-reviewer.agent.md'))).toBe(true)
        expect(existsSync(path.join(targetDir, 'ui-validator.agent.md'))).toBe(false)

        const forced = runSyncAgents({
            args: ['--target', targetDir, '--force', '--agent', 'code-reviewer'],
            sourceDir,
            log: () => {},
        })
        expect(forced.exitCode).toBe(0)
        expect(forced.results[0].status).toBe('synced')
    })

    it('--help 返回 0，参数缺值或后继为 flag 时返回 2', () => {
        const sourceDir = createSource()
        let helpOutput = ''
        const help = runSyncAgents({
            args: ['--help'],
            sourceDir,
            log: (message) => {
                helpOutput += message
            },
        })
        expect(help.exitCode).toBe(0)
        expect(helpOutput).toContain('sync-agents.mjs')
        expect(helpOutput).not.toContain('undefined')

        expect(() => parseArgs(['--target'])).toThrow('缺少参数值')
        expect(() => parseArgs(['--target', '--dry-run'])).toThrow('缺少参数值')
        expect(() => parseArgs(['--agent', '--dry-run'])).toThrow('缺少参数值')

        expect(runSyncAgents({
            args: ['--target', '--dry-run'],
            sourceDir,
            log: () => {},
        }).exitCode).toBe(2)
    })
})
