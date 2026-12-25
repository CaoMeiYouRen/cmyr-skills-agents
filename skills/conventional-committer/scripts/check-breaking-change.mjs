#!/usr/bin/env node
/**
 * 校验单个提交消息的破坏性标记与人工确认记录。
 *
 * 判定口径与 `skills/conventional-committer/SKILL.md` 的「破坏性提交」一致：
 * - 破坏性标记：header 含 `!`，或 footer 含 `BREAKING CHANGE:`；
 * - `BREAKING-CHANGE:` 为禁用写法，出现即失败；
 * - 命中破坏性标记时必须同时含 `Breaking-Review:`，格式合法且位于第一个 `BREAKING CHANGE:` 之前；
 * - header 含 `!` 时必须有非空的 `BREAKING CHANGE:` footer；
 * - 脚本只验证记录存在且格式合法（不校验日期真实性、短哈希与被确认树的对应关系），
 *   不验证确认人是否真实看过或迁移路径是否完整；机检通过不等于人工确认已完成。
 * - `Breaking-Review:` 是人工确认记录，只能由用户本人确认并提供；AI 不得自行填写、补写、
 *   代写、猜测、改写或伪造。校验失败时不得通过补写或改写记录绕过，应停止请用户确认或改为非破坏性提交。
 *
 * 用法：
 *   node <skill-dir>/scripts/check-breaking-change.mjs --file <path>
 *   node <skill-dir>/scripts/check-breaking-change.mjs --message "<完整提交消息>"
 *   node <skill-dir>/scripts/check-breaking-change.mjs < <path>
 * 退出码：0 通过；1 校验失败；2 参数或读取错误。
 * 导出 analyzeCommitMessage 纯函数便于单测。
 */
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const BREAKING_REVIEW_PATTERN = /^\S+ \d{4}-\d{2}-\d{2} (approved|approved-with-migration)(\s+@[0-9a-f]{7,40})?$/

// Conventional header：<type>(<scope>)!: <subject>；仅对合法 header 判定 `!`，
// 避免把 `Revert "feat!: x"` 等非 header 首行误判为破坏性提交。
const BANG_HEADER_PATTERN = /^[A-Za-z][\w-]*(?:\([^)]*\))?!:/

function isBangHeader(firstLine) {
    return BANG_HEADER_PATTERN.test(firstLine)
}

export function analyzeCommitMessage(message) {
    const normalized = String(message ?? '').replace(/\r\n/g, '\n')
    const lines = normalized.split('\n')
    const firstLine = lines[0] ?? ''
    const errors = []

    if (normalized.trim() === '') {
        errors.push('提交消息为空')
    }

    const hasBangHeader = isBangHeader(firstLine)
    const breakingChangeIndexes = []
    const hyphenatedIndexes = []
    const reviewEntries = []

    lines.forEach((line, index) => {
        if (/^BREAKING-CHANGE:/.test(line)) {
            hyphenatedIndexes.push(index)
        }
        if (/^BREAKING CHANGE:/.test(line)) {
            breakingChangeIndexes.push(index)
            const description = line.slice('BREAKING CHANGE:'.length).trim()
            if (!description) {
                errors.push(`第 ${index + 1} 行：BREAKING CHANGE: 描述为空`)
            }
        }
        if (/^Breaking-Review:/.test(line)) {
            const match = line.match(/^Breaking-Review: (.+)$/)
            const value = match ? match[1] : ''
            const valid = match !== null && BREAKING_REVIEW_PATTERN.test(value)
            reviewEntries.push({ index, valid })
            if (!valid) {
                errors.push(`第 ${index + 1} 行：Breaking-Review 格式不合法（记录须由用户本人确认并提供，AI 不得猜填、代填或改写）`)
            }
        }
    })

    const hasBreakingChange = breakingChangeIndexes.length > 0
    const hasHyphenatedBreakingChange = hyphenatedIndexes.length > 0
    const firstBreakingChangeIndex = hasBreakingChange ? breakingChangeIndexes[0] : -1
    const hasBreakingReview = reviewEntries.length > 0
    const isBreaking = hasBangHeader || hasBreakingChange || hasHyphenatedBreakingChange

    if (hasHyphenatedBreakingChange) {
        errors.push('禁止使用连字符 BREAKING-CHANGE:，请改为 BREAKING CHANGE:')
    }
    if (hasBangHeader && !hasBreakingChange) {
        errors.push('header 含 ! 但缺少 BREAKING CHANGE: footer')
    }
    if (isBreaking && !hasBreakingReview) {
        errors.push('缺少 Breaking-Review: 人工确认记录（只能由用户本人确认并提供，AI 不得自行补写；请停止请用户确认或改为非破坏性提交）')
    }
    if (hasBreakingReview && hasBreakingChange) {
        const misplaced = reviewEntries.some((entry) => entry.index > firstBreakingChangeIndex)
        if (misplaced) {
            errors.push('Breaking-Review: 必须位于第一个 BREAKING CHANGE: 之前')
        }
    }

    const uniqueErrors = [...new Set(errors)]
    return {
        isBreaking,
        hasBangHeader,
        hasBreakingChange,
        hasHyphenatedBreakingChange,
        hasBreakingReview,
        valid: uniqueErrors.length === 0,
        errors: uniqueErrors,
    }
}

const OPTION_NAMES = new Set(['--file', '-f', '--message', '-m', '--help', '-h'])

function parseArgs(args) {
    const opts = { file: null, message: null, help: false }
    for (let i = 0; i < args.length; i++) {
        const arg = args[i]
        switch (arg) {
            case '--file':
            case '-f': {
                const value = args[i + 1]
                if (value === undefined || value === '' || OPTION_NAMES.has(value)) {
                    throw new Error(`${arg} 需要路径参数`)
                }
                opts.file = value
                i++
                break
            }
            case '--message':
            case '-m': {
                const value = args[i + 1]
                if (value === undefined || OPTION_NAMES.has(value)) {
                    throw new Error(`${arg} 需要消息文本`)
                }
                opts.message = value
                i++
                break
            }
            case '--help':
            case '-h':
                opts.help = true
                break
            default:
                throw new Error(`未知参数：${arg}`)
        }
    }
    if (opts.file && opts.message !== null) {
        throw new Error('--file 与 --message 不能同时使用')
    }
    return opts
}

function printHelp() {
    console.info(`
check-breaking-change.mjs — 校验提交消息的破坏性标记与 Breaking-Review 记录

用法:
  node <skill-dir>/scripts/check-breaking-change.mjs --file <path>
  node <skill-dir>/scripts/check-breaking-change.mjs --message "<完整提交消息>"
  node <skill-dir>/scripts/check-breaking-change.mjs < <path>
  node <skill-dir>/scripts/check-breaking-change.mjs --help

退出码:
  0 通过；1 校验失败；2 参数或读取错误

说明:
  Breaking-Review 是人工确认记录，只能由用户本人确认并提供；AI 不得自行填写、补写、代写、改写或伪造。
  脚本只校验格式与位置，不验证真实授权或人工是否确认；校验失败时不得自行补写或改写记录，
  应停止请用户本人确认，或改为非破坏性实现 / 提交。
`.trim())
}

export function run(args = process.argv.slice(2), stdin = () => readFileSync(0, 'utf8')) {
    let opts
    try {
        opts = parseArgs(args)
    } catch (error) {
        console.error(`✗ ${error.message}`)
        return 2
    }
    if (opts.help) {
        printHelp()
        return 0
    }

    let message
    try {
        if (opts.file) {
            message = readFileSync(opts.file, 'utf8')
        } else if (opts.message !== null) {
            message = opts.message
        } else {
            message = stdin()
        }
    } catch (error) {
        console.error(`✗ 无法读取提交消息：${error.message}`)
        return 2
    }

    const result = analyzeCommitMessage(message)
    if (!result.valid) {
        for (const error of result.errors) {
            console.error(`✗ ${error}`)
        }
        return 1
    }
    console.info(result.isBreaking ? '✓ 破坏性提交记录格式校验通过（机检不验证人工确认真实性）' : '✓ 非破坏性提交，无需 Breaking-Review')
    return 0
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return process.argv[1] === fileURLToPath(metaUrl)
}

if (isExecutedDirectly(import.meta.url)) {
    process.exit(run())
}
