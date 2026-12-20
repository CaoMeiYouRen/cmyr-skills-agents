import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
    collectSourceAgents,
    diffAgentFile,
    discoverGlobalAgentDirs,
    getGlobalAgentDirs,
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
    it('按候选目录发现已存在的全局 agent 目录', () => {
        const home = makeDir('sync-agents-home-')
        expect(getGlobalAgentDirs(home)).toHaveLength(3)
        expect(discoverGlobalAgentDirs(home)).toEqual([])
        mkdirSync(path.join(home, '.config', 'opencode', 'agents'), { recursive: true })
        expect(discoverGlobalAgentDirs(home).map((item) => item.path)).toEqual([
            path.join(home, '.config', 'opencode', 'agents'),
        ])
        expect(resolveTargets({ targets: [], allTargets: true }, home).map((item) => item.path)).toEqual([
            path.join(home, '.config', 'opencode', 'agents'),
        ])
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
