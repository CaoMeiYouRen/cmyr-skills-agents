import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import {
    deriveTimeGate,
    describeScheduleLabel,
    loadRoutineTemplates,
    parseFlatFrontmatter,
    parseScheduleSpec,
    validateProjectRoutines,
} from './routines-lib.mjs'
import { checkRoutines, runCli } from './check-routines.mjs'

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

function createTemplatesDir() {
    const root = makeDir('routines-templates-')
    writeFile(root, 'README.md', '# ignored\n')
    writeFile(root, 'daily-ci.md', `---
name: daily-ci
description: 每日 CI
version: 1
defaultSchedule: daily 12:00
---

# {{projectName}} daily-ci

项目：{{projectPath}} 分支：{{branch}} 时间闸门：{{timeGate}}（{{scheduleLabel}}，{{timezone}}，max={{timeGateMaxWait}}）

## 项目差异
{{projectDiff}}
`)
    writeFile(root, 'daily-todo.md', `---
name: daily-todo
description: 每日待办
version: 1
---

# {{projectName}} daily-todo

项目：{{projectPath}} 分支：{{branch}} 待办：{{todoFile}} 时间闸门：{{timeGate}}

## 项目差异
{{projectDiff}}
`)
    return root
}

function createProject(files) {
    const root = makeDir('routines-project-')
    for (const [relativePath, content] of Object.entries(files)) {
        writeFile(root, relativePath, content)
    }
    return root
}

const dailyCiConfig = `---
routine: daily-ci
task-name: 午间 CI 巡检修复
schedule: daily 12:00
timezone: Asia/Shanghai
model: opencode-go/deepseek-v4.1-flash
variant: high
agent: Full Stack Master (全栈大师)
branch: master
---

- 只写项目差异。
`

function errorCodes(result) {
    return result.errors.map((item) => item.code)
}

function warningCodes(result) {
    return result.warnings.map((item) => item.code)
}

describe('schedule parsing', () => {
    it('解析 daily / weekly / cron / once 并生成标签与时间闸门', () => {
        const daily = parseScheduleSpec('daily 12:00')
        expect(daily).toEqual({ kind: 'daily', times: ['12:00'] })
        expect(describeScheduleLabel(daily)).toBe('每天 12:00')
        expect(deriveTimeGate(daily)).toBe('12:00')

        const weekly = parseScheduleSpec('weekly 5,1 13:00')
        expect(weekly).toEqual({ kind: 'weekly', weekdays: [1, 5], times: ['13:00'] })
        expect(describeScheduleLabel(weekly)).toBe('每周一、周五 13:00')
        expect(deriveTimeGate(weekly)).toBe('13:00')

        const cronWeekly = parseScheduleSpec('cron 0 13 * * 5')
        expect(cronWeekly).toEqual({ kind: 'cron', cron: '0 13 * * 5' })
        expect(describeScheduleLabel(cronWeekly)).toBe('每周五 13:00')
        expect(deriveTimeGate(cronWeekly)).toBe('13:00')

        const cronMonthly = parseScheduleSpec('cron 59 11 1 * *')
        expect(describeScheduleLabel(cronMonthly)).toBe('每月 1 日 11:59')
        expect(deriveTimeGate(cronMonthly)).toBe('11:59')

        const once = parseScheduleSpec('once 2026-12-31 08:30')
        expect(once).toEqual({ kind: 'once', date: '2026-12-31', time: '08:30' })
        expect(deriveTimeGate(once)).toBe('08:30')
    })

    it('拒绝非法 schedule', () => {
        expect(() => parseScheduleSpec('daily 24:00')).toThrow('HH:mm')
        expect(() => parseScheduleSpec('weekly 7 13:00')).toThrow()
        expect(() => parseScheduleSpec('cron * * *')).toThrow('5 段')
        expect(() => parseScheduleSpec('cron 99 12 * * *')).toThrow('越界')
        expect(() => parseScheduleSpec('cron 0 24 * * *')).toThrow('越界')
        expect(parseScheduleSpec('cron */5 8-18 * * 1-5')).toEqual({ kind: 'cron', cron: '*/5 8-18 * * 1-5' })
        expect(() => parseScheduleSpec('once 2026-02-30 10:00')).toThrow('无效日期')
        expect(() => parseScheduleSpec('hourly 12:00')).toThrow('schedule 格式')
    })

    it('解析平铺 frontmatter，拒绝嵌套/缩进/重复 key', () => {
        const ok = parseFlatFrontmatter('---\nroutine: daily-ci\nvariant: "high"\n---\n\n正文\n')
        expect(ok.valid).toBe(true)
        expect(ok.data).toEqual({ routine: 'daily-ci', variant: 'high' })
        expect(ok.body.trim()).toBe('正文')

        const nested = parseFlatFrontmatter('---\nschedule:\n  kind: daily\n---\n')
        expect(nested.valid).toBe(false)
        expect(nested.error).toContain('平铺 key: value')

        const duplicate = parseFlatFrontmatter('---\nroutine: a\nroutine: b\n---\n')
        expect(duplicate.valid).toBe(false)
        expect(duplicate.error).toContain('重复')

        const unclosed = parseFlatFrontmatter('---\nroutine: daily-ci\n')
        expect(unclosed.valid).toBe(false)
    })
})

describe('loadRoutineTemplates', () => {
    it('加载模板并忽略 README，提取参数与默认调度', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        expect(catalog.ok).toBe(true)
        expect([...catalog.templates.keys()]).toEqual(['daily-ci', 'daily-todo'])
        expect(catalog.templates.get('daily-ci').params).toEqual(['branch'])
        expect(catalog.templates.get('daily-todo').params).toEqual(['branch', 'todoFile'])
    })

    it('报告缺失/非法 frontmatter、锚点、硬编码路径与非法 UTF-8', () => {
        const templatesDir = makeDir('routines-bad-templates-')
        writeFile(templatesDir, 'missing-anchor.md', '---\nname: missing-anchor\ndescription: x\nversion: 1\n---\n\n正文\n')
        writeFile(templatesDir, 'hardcoded.md', '---\nname: hardcoded\ndescription: x\nversion: 1\n---\n\ncd /root/projects/foo\n{{projectDiff}}\n')
        writeFile(templatesDir, 'nested.md', '---\nname: nested\ndescription: x\nversion: 1\nmetadata:\n  a: b\n---\n\n正文 {{projectDiff}}\n')
        writeFile(templatesDir, 'bad-utf8.md', Buffer.from([0xff, 0xfe, 0x00]))
        const catalog = loadRoutineTemplates(templatesDir)
        expect(catalog.ok).toBe(false)
        expect(errorCodes(catalog)).toEqual(expect.arrayContaining([
            'missing-project-diff-anchor',
            'hardcoded-path',
            'invalid-frontmatter',
            'invalid-utf8',
        ]))
    })
})

describe('validateProjectRoutines', () => {
    it('渲染共享模板 + 项目差异，注入系统参数与项目参数', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': dailyCiConfig,
        })
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(true)
        expect(result.errors).toEqual([])
        expect(result.routines).toHaveLength(1)
        const routine = result.routines[0]
        expect(routine.taskName).toBe('午间 CI 巡检修复')
        expect(routine.schedule).toEqual({ kind: 'daily', times: ['12:00'], timezone: 'Asia/Shanghai' })
        expect(routine.model).toEqual({ raw: 'opencode-go/deepseek-v4.1-flash', providerID: 'opencode-go', modelID: 'deepseek-v4.1-flash' })
        expect(routine.prompt).toContain(path.resolve(projectDir))
        expect(routine.prompt).toContain('分支：master')
        expect(routine.prompt).toContain('时间闸门：12:00（每天 12:00，Asia/Shanghai，max=180）')
        expect(routine.prompt).toContain('- 只写项目差异。')
        expect(routine.prompt).not.toContain('{{branch}}')
    })

    it('允许项目差异与参数值包含字面量 {{...}}（不二次插值）', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': `---
routine: daily-ci
task-name: 字面量示例
schedule: daily 12:00
model: opencode-go/deepseek-v4.1-flash
branch: feature/{{ticket}}
---

- Vue 模板示例：\`{{msg}}\` 与文档占位符 \`{{ branch }}\` 原样保留。
`,
        })
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(true)
        expect(result.errors).toEqual([])
        expect(result.routines[0].prompt).toContain('{{msg}}')
        expect(result.routines[0].prompt).toContain('feature/{{ticket}}')
    })

    it('检测并允许显式豁免 prompt 中的 snippet 语法', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': `---
routine: daily-ci
task-name: snippet 风险
schedule: daily 12:00
model: opencode-go/deepseek-v4.1-flash
branch: master
---

- 文档片段：#include 示例
`,
        })
        const rejected = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(rejected.ok).toBe(false)
        expect(errorCodes(rejected)).toContain('snippet-syntax')

        writeFile(projectDir, '.ai/routines/daily-ci.md', `---
routine: daily-ci
task-name: snippet 风险
schedule: daily 12:00
model: opencode-go/deepseek-v4.1-flash
branch: master
allow-snippet-syntax: true
---

- 文档片段：#include 示例
`)
        const allowed = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(allowed.ok).toBe(true)
        expect(warningCodes(allowed)).toContain('snippet-syntax-allowed')
    })

    it('校验缺失模板、未知/缺失参数、非法字段与重复任务名', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': dailyCiConfig,
            '.ai/routines/daily-todo.md': `---
routine: daily-todo
task-name: 午间 CI 巡检修复
schedule: daily 18:00
model: invalid-model
enabled: maybe
branch: master
unknownKey: x
---

- 重复 task-name、缺失 todoFile、非法 model/enabled、未知参数。
`,
            '.ai/routines/missing.md': '---\nroutine: missing\ntask-name: x\nschedule: daily 01:00\nmodel: a/b\n---\n\n- x\n',
        })
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'duplicate-task-name',
            'missing-template',
            'invalid-model',
            'invalid-enabled',
            'unknown-parameter',
            'missing-parameter',
        ]))
    })

    it('校验时间闸门显式覆盖告警、空差异告警与硬编码路径错误', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': `---
routine: daily-ci
task-name: CI 任务
schedule: daily 12:00
time-gate: '13:00'
model: opencode-go/deepseek-v4.1-flash
branch: master
---

- 使用 /root/projects/demo 这个路径。
`,
        })
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toContain('hardcoded-path')
        expect(warningCodes(result)).toContain('time-gate-mismatch')

        for (const pathText of ['参数：--dir=/tmp/demo', '路径：/opt/demo', '中文：：/home/demo', '盘符：D:\\demo', '斜杠：C:/demo', 'UNC：\\\\server\\share\\demo']) {
            const badProject = createProject({
                '.ai/routines/daily-ci.md': `---
routine: daily-ci
task-name: 路径示例
schedule: daily 12:00
model: opencode-go/deepseek-v4.1-flash
branch: master
---

- ${pathText}
`,
            })
            const badResult = validateProjectRoutines({ projectDir: badProject, templates: catalog.templates })
            expect(errorCodes(badResult)).toContain('hardcoded-path')
        }
    })

    it('拒绝含空白的 model 值', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/daily-ci.md': `---
routine: daily-ci
task-name: 模型空白
schedule: daily 12:00
model: "a b/c"
branch: master
---

- 差异。
`,
        })
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(errorCodes(result)).toContain('invalid-model')
    })

    it('检测重复 prompt、非法 UTC-8/CRLF、符号链接逃逸与超长 prompt', () => {
        const templatesDir = makeDir('routines-duplicate-templates-')
        const body = `---
name: %NAME%
description: dup
version: 1
---

同内容 {{projectPath}} {{branch}} {{projectDiff}}
`
        for (const name of ['dup-a', 'dup-b', 'big']) {
            writeFile(templatesDir, `${name}.md`, body.replace('%NAME%', name) + (name === 'big' ? 'x'.repeat(20_001) : ''))
        }
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = createProject({
            '.ai/routines/dup-a.md': '---\nroutine: dup-a\ntask-name: A\nschedule: daily 01:00\nmodel: a/b\nbranch: main\n---\n',
            '.ai/routines/dup-b.md': '---\nroutine: dup-b\ntask-name: B\nschedule: daily 02:00\nmodel: a/b\nbranch: main\n---\n',
            '.ai/routines/big.md': '---\r\nroutine: big\r\ntask-name: Big\r\nschedule: daily 03:00\r\nmodel: a/b\r\nbranch: main\r\n---\r\n\r\n- x\r\n',
        })
        const outsideDir = makeDir('routines-outside-')
        writeFile(outsideDir, 'outside.md', '---\nroutine: big\ntask-name: Outside\nschedule: daily 04:00\nmodel: a/b\nbranch: main\n---\n')
        symlinkSync(path.join(outsideDir, 'outside.md'), path.join(projectDir, '.ai', 'routines', 'escape.md'))
        writeFile(projectDir, '.ai/routines/bad-utf8.md', Buffer.from([0xff, 0xfe]))

        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toEqual(expect.arrayContaining([
            'duplicate-prompt',
            'path-outside-project',
            'invalid-utf8',
            'prompt-too-long',
        ]))
        expect(warningCodes(result)).toContain('crlf-line-endings')
    })

    it('配置目录不存在时报错', () => {
        const templatesDir = createTemplatesDir()
        const catalog = loadRoutineTemplates(templatesDir)
        const projectDir = makeDir('routines-empty-project-')
        const result = validateProjectRoutines({ projectDir, templates: catalog.templates })
        expect(result.ok).toBe(false)
        expect(errorCodes(result)).toContain('config-dir-missing')
    })
})

describe('check-routines CLI', () => {
    it('仓库内共享模板校验通过', () => {
        const result = checkRoutines()
        expect(result.ok).toBe(true)
        expect(result.templates.map((item) => item.name)).toEqual(['daily-ci', 'daily-scan', 'daily-todo', 'monthly-audit', 'weekly-audit'])
    })

    it('推送型共享模板包含发布确认与 git log 审计要求', () => {
        const templatesDir = fileURLToPath(new URL('../routines', import.meta.url))
        const catalog = loadRoutineTemplates(templatesDir)
        expect(catalog.ok).toBe(true)
        for (const name of ['daily-ci', 'daily-todo', 'daily-scan']) {
            const body = catalog.templates.get(name)?.body ?? ''
            expect(body).toContain('发布与推送触发门禁')
            expect(body).toContain('git log 审计')
            expect(body).toContain('预期版本')
            expect(body).toContain('Breaking-Review')
            expect(body).toContain('概括性授权')
            expect(body).toContain('尚未触发 release，需用户确认')
            expect(body).toContain('--no-verify')
        }
    })

    it('runCli 支持 --json 与错误退出码', () => {
        const templatesDir = createTemplatesDir()
        const projectDir = createProject({ '.ai/routines/daily-ci.md': dailyCiConfig })
        let output = ''
        const success = runCli({
            args: ['--templates-dir', templatesDir, '--project', projectDir, '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
        })
        expect(success.exitCode).toBe(0)
        expect(JSON.parse(output).ok).toBe(true)

        const bad = runCli({
            args: ['--unknown'],
            log: () => {},
            errorLog: () => {},
        })
        expect(bad.exitCode).toBe(2)

        for (const badArgs of [['--templates-dir='], ['--project='], ['--templates-dir', '--json'], ['--project', '-x']]) {
            expect(runCli({
                args: badArgs,
                log: () => {},
                errorLog: () => {},
            }).exitCode).toBe(2)
        }
    })
})
