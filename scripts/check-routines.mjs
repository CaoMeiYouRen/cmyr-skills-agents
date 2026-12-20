#!/usr/bin/env node

/**
 * check-routines.mjs — 校验共享 routine 模板与项目 `.ai/routines/*.md` 差异配置。
 *
 * 用法：
 *   node scripts/check-routines.mjs [--templates-dir <path>] [--project <path>]... [--json]
 *
 * 只读检查，不修改任何文件。
 */

import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { loadRoutineTemplates, validateProjectRoutines } from './routines-lib.mjs'

function parseArgs(argv) {
    const options = { projects: [], templatesDir: null, json: false, help: false }
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (arg === '--project' || arg === '-p') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error(`${arg} 缺少路径`)
            }
            const projects = value.split(',').map((item) => item.trim()).filter(Boolean)
            if (projects.length === 0) {
                throw new Error(`${arg} 缺少路径`)
            }
            options.projects.push(...projects)
        } else if (arg.startsWith('--project=')) {
            const projects = arg.slice('--project='.length).split(',').map((item) => item.trim()).filter(Boolean)
            if (projects.length === 0) {
                throw new Error('--project 缺少路径')
            }
            options.projects.push(...projects)
        } else if (arg === '--templates-dir') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error('--templates-dir 缺少路径')
            }
            options.templatesDir = value
        } else if (arg.startsWith('--templates-dir=')) {
            options.templatesDir = arg.slice('--templates-dir='.length)
            if (!options.templatesDir) {
                throw new Error('--templates-dir 缺少路径')
            }
        } else if (arg === '--json') {
            options.json = true
        } else if (arg === '--help' || arg === '-h') {
            options.help = true
        } else {
            throw new Error(`未知参数：${arg}`)
        }
    }
    return options
}

function printHelp() {
    return `
check-routines.mjs — 校验共享 routine 模板与项目差异配置

用法:
  node scripts/check-routines.mjs [options]

选项:
  --project, -p <path>     项目根目录，可重复或逗号分隔（读取 .ai/routines）
  --templates-dir <path>   共享模板目录，默认本仓库 routines/
  --json                   输出 JSON
  --help, -h               显示帮助信息
`.trim()
}

function defaultTemplatesDir() {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'routines')
}

function formatIssueLine(item) {
    const location = item.file ? ` ${item.file}` : ''
    const icon = item.severity === 'error' ? '✗' : '!'
    return `  ${icon} [${item.code}]${location}: ${item.message}`
}

export function checkRoutines({ templatesDir = defaultTemplatesDir(), projects = [] } = {}) {
    const catalog = loadRoutineTemplates(templatesDir)
    const projectResults = projects.map((projectDir) => {
        const resolvedProject = path.resolve(projectDir)
        const validation = validateProjectRoutines({
            projectDir: resolvedProject,
            templates: catalog.templates,
        })
        return {
            project: path.basename(resolvedProject),
            directory: resolvedProject,
            ok: validation.ok,
            errors: validation.errors,
            warnings: validation.warnings,
            routines: validation.routines.map((routine) => ({
                routine: routine.routine,
                configPath: routine.configPath,
                taskName: routine.taskName,
                schedule: routine.schedule,
                timeGate: routine.timeGate,
                promptChars: routine.prompt.length,
            })),
        }
    })
    const ok = catalog.ok && projectResults.every((project) => project.ok)
    return {
        ok,
        templates: [...catalog.templates.values()].map((template) => ({
            name: template.name,
            description: template.description,
            version: template.version,
            params: template.params,
        })),
        templateErrors: catalog.errors,
        templateWarnings: catalog.warnings,
        projects: projectResults,
    }
}

export function runCli({
    args = process.argv.slice(2),
    templatesDir,
    log = console.log,
    errorLog = console.error,
} = {}) {
    let options
    try {
        options = parseArgs(args)
    } catch (parseError) {
        errorLog(`[check-routines] ${parseError.message}`)
        return { exitCode: 2, result: null }
    }
    if (options.help) {
        log(printHelp())
        return { exitCode: 0, result: null }
    }
    if (options.projects.some((project) => !existsSync(path.resolve(project)))) {
        errorLog(`项目目录不存在：${options.projects.filter((project) => !existsSync(path.resolve(project))).join(', ')}`)
        return { exitCode: 2, result: null }
    }
    const result = checkRoutines({
        templatesDir: templatesDir ?? options.templatesDir ?? defaultTemplatesDir(),
        projects: options.projects,
    })
    if (options.json) {
        log(JSON.stringify(result, null, 2))
    } else {
        const lines = []
        for (const item of result.templateErrors) {
            lines.push(formatIssueLine(item))
        }
        for (const item of result.templateWarnings) {
            lines.push(formatIssueLine(item))
        }
        if (result.templates.length > 0) {
            lines.push(`模板：${result.templates.length} 个（${result.templates.map((item) => item.name).join(', ')}）`)
        }
        for (const project of result.projects) {
            const icon = project.ok ? (project.warnings.length === 0 ? '✓' : '!') : '✗'
            lines.push(`${icon} ${project.project} (${project.directory}): ${project.errors.length} errors, ${project.warnings.length} warnings, ${project.routines.length} routines`)
            for (const item of project.errors) {
                lines.push(formatIssueLine(item))
            }
            for (const item of project.warnings) {
                lines.push(formatIssueLine(item))
            }
        }
        lines.push(result.ok ? '\nroutine 校验通过' : '\nroutine 校验失败')
        log(lines.join('\n'))
    }
    return { exitCode: result.ok ? 0 : 1, result }
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return path.resolve(process.argv[1]) === fileURLToPath(metaUrl)
}

if (isExecutedDirectly(import.meta.url)) {
    const { exitCode } = runCli()
    if (exitCode !== 0) {
        process.exitCode = exitCode
    }
}
