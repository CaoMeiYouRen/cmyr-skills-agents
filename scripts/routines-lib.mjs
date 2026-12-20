/**
 * routines-lib.mjs — 共享定时任务模板（routine）读取、校验、渲染与 OpenChamber 同步计划纯函数。
 *
 * 设计目标：
 * - 共享模板只在 cmyr-skills-agents 的 routines/ 维护；项目仓库只保留 `.ai/routines/<routine>.md` 差异/参数。
 * - 默认只读：校验、渲染、diff/sync-plan 不写文件；`--apply` 由 CLI 显式触发并通过 OpenChamber CLI 执行。
 * - 所有路径/编码/参数/重复 prompt 错误结构化返回，便于 CLI 与测试复用。
 */

import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

export const SYSTEM_PARAMETERS = Object.freeze([
    'projectPath',
    'projectName',
    'scheduleLabel',
    'timezone',
    'timeGate',
    'timeGateMaxWait',
    'projectDiff',
])

export const RESERVED_CONFIG_FIELDS = Object.freeze([
    'routine',
    'task-name',
    'enabled',
    'schedule',
    'timezone',
    'model',
    'variant',
    'agent',
    'time-gate',
    'time-gate-max-wait-min',
    'allow-snippet-syntax',
])

export const OPENCHAMBER_LIMITS = Object.freeze({
    maxTaskNameLength: 80,
    maxPromptLength: 20_000,
})

const PLACEHOLDER_RE = /\{\{([A-Za-z0-9_-]+)\}\}/g
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const HARDCODED_PATH_RE = /(?<![A-Za-z0-9._-])(?:\/(?:root|home|mnt|Users|opt|var|tmp|srv)\/|[A-Za-z]:[\\/]|\\\\[A-Za-z0-9_.-]+\\[A-Za-z0-9_.$-]+)/
const SNIPPET_SYNTAX_RE = /#([a-z0-9][a-z0-9_-]{0,79})/gi
const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function issue(code, severity, file, message) {
    return { code, severity, file, message }
}

function error(code, file, message) {
    return issue(code, 'error', file, message)
}

function warning(code, file, message) {
    return issue(code, 'warning', file, message)
}

export function normalizeNewlines(text) {
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function readUtf8File(filePath) {
    const bytes = readFileSync(filePath)
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (text.includes('\u0000')) {
        throw new Error('包含 NUL 字节')
    }
    return text
}

/**
 * 解析覆盖配置/模板的最小 YAML frontmatter：仅支持平铺 `key: value` 子集。
 */
export function parseFlatFrontmatter(content) {
    const normalized = normalizeNewlines(content).replace(/^\uFEFF/, '')
    const lines = normalized.split('\n')
    if (lines[0]?.trim() !== '---') {
        return { present: false, valid: true, data: {}, body: normalized, endLine: 0 }
    }
    let endLine = -1
    for (let i = 1; i < lines.length; i++) {
        if (lines[i].trim() === '---') {
            endLine = i
            break
        }
    }
    if (endLine === -1) {
        return { present: true, valid: false, data: {}, body: '', error: 'frontmatter 缺少闭合的 ---' }
    }
    const data = {}
    for (let i = 1; i < endLine; i++) {
        const rawLine = lines[i]
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) {
            continue
        }
        const match = /^\s+/.test(rawLine) ? null : /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
        if (!match) {
            return {
                present: true,
                valid: false,
                data,
                body: '',
                error: `frontmatter 仅支持平铺 key: value，无法解析第 ${i + 1} 行：${line.slice(0, 80)}`,
            }
        }
        const [, key, rawValue] = match
        if (Object.hasOwn(data, key)) {
            return {
                present: true,
                valid: false,
                data,
                body: '',
                error: `frontmatter key 重复：${key}（第 ${i + 1} 行）`,
            }
        }
        data[key] = rawValue.trim().replace(/^(['"])(.*)\1$/, '$2')
    }
    return {
        present: true,
        valid: true,
        data,
        body: lines.slice(endLine + 1).join('\n'),
        endLine: endLine + 1,
    }
}

export function detectHardcodedAbsolutePath(text) {
    const match = HARDCODED_PATH_RE.exec(String(text ?? ''))
    return match ? match[0] : null
}

export function validateTimezone(timezone) {
    if (typeof timezone !== 'string' || !timezone.trim()) {
        return false
    }
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: timezone.trim() }).format(new Date(0))
        return true
    } catch {
        return false
    }
}

function parseTime(value, label = 'time') {
    if (typeof value !== 'string' || !TIME_PATTERN.test(value.trim())) {
        throw new Error(`${label} 必须是 HH:mm`)
    }
    return value.trim()
}

function parseDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
        throw new Error('date 必须是 YYYY-MM-DD')
    }
    const normalized = value.trim()
    const [year, month, day] = normalized.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw new Error(`无效日期：${normalized}`)
    }
    return normalized
}

function validateCronField(field, min, max, label) {
    if (typeof field !== 'string' || !field) {
        throw new Error(`cron ${label} 不能为空`)
    }
    for (const part of field.split(',')) {
        const [base, step, ...rest] = part.split('/')
        if (rest.length > 0 || !base) {
            throw new Error(`cron ${label} 非法：${field}`)
        }
        if (step !== undefined && (!/^\d+$/.test(step) || Number(step) <= 0)) {
            throw new Error(`cron ${label} 步长非法：${field}`)
        }
        if (base === '*') {
            continue
        }
        const range = /^(\d+)-(\d+)$/.exec(base)
        if (range) {
            const start = Number(range[1])
            const end = Number(range[2])
            if (start < min || end > max || start > end) {
                throw new Error(`cron ${label} 范围越界：${field}`)
            }
            continue
        }
        if (!/^\d+$/.test(base)) {
            throw new Error(`cron ${label} 非法：${field}`)
        }
        const value = Number(base)
        if (value < min || value > max) {
            throw new Error(`cron ${label} 越界：${field}`)
        }
    }
}

/**
 * 解析项目配置中的 schedule 字符串：
 * - `daily HH:mm`
 * - `weekly 0,1,2 HH:mm`
 * - `cron <5-field-cron>`
 * - `once YYYY-MM-DD HH:mm`
 */
export function parseScheduleSpec(raw) {
    if (typeof raw !== 'string' || !raw.trim()) {
        throw new Error('schedule 不能为空')
    }
    const value = raw.trim().replace(/\s+/g, ' ')
    let match = /^daily (\S+)$/.exec(value)
    if (match) {
        return { kind: 'daily', times: [parseTime(match[1], 'daily 时间')] }
    }
    match = /^weekly ([0-6](?:,[0-6])*) (\S+)$/.exec(value)
    if (match) {
        const weekdays = [...new Set(match[1].split(',').map(Number))].sort((a, b) => a - b)
        return { kind: 'weekly', weekdays, times: [parseTime(match[2], 'weekly 时间')] }
    }
    match = /^once (\d{4}-\d{2}-\d{2}) (\S+)$/.exec(value)
    if (match) {
        return { kind: 'once', date: parseDate(match[1]), time: parseTime(match[2], 'once 时间') }
    }
    match = /^cron (.+)$/.exec(value)
    if (match) {
        const cron = match[1].trim()
        const fields = cron.split(/\s+/)
        if (fields.length !== 5) {
            throw new Error(`cron 必须是 5 段表达式：${cron}`)
        }
        validateCronField(fields[0], 0, 59, 'minute')
        validateCronField(fields[1], 0, 23, 'hour')
        validateCronField(fields[2], 1, 31, 'day')
        validateCronField(fields[3], 1, 12, 'month')
        validateCronField(fields[4], 0, 7, 'weekday')
        return { kind: 'cron', cron }
    }
    throw new Error('schedule 格式应为 daily HH:mm / weekly 0,1 HH:mm / cron <expr> / once YYYY-MM-DD HH:mm')
}

export function withTimezone(schedule, timezone) {
    return { ...schedule, timezone }
}

export function deriveTimeGate(schedule) {
    if (!schedule || typeof schedule !== 'object') {
        return null
    }
    if (schedule.kind === 'daily' || schedule.kind === 'weekly') {
        return schedule.times?.[0] ?? null
    }
    if (schedule.kind === 'once') {
        return schedule.time ?? null
    }
    if (schedule.kind === 'cron') {
        const fields = String(schedule.cron ?? '').trim().split(/\s+/)
        const minute = Number(fields[0])
        const hour = Number(fields[1])
        if (/^\d{1,2}$/.test(fields[0] ?? '') && /^\d{1,2}$/.test(fields[1] ?? '') && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
            return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
        }
    }
    return null
}

export function describeScheduleLabel(schedule) {
    if (!schedule || typeof schedule !== 'object') {
        return ''
    }
    if (schedule.kind === 'daily') {
        return `每天 ${(schedule.times ?? []).join('、')}`
    }
    if (schedule.kind === 'weekly') {
        const days = (schedule.weekdays ?? []).map((day) => WEEKDAY_NAMES[day] ?? String(day)).join('、')
        return `每${days} ${(schedule.times ?? []).join('、')}`
    }
    if (schedule.kind === 'once') {
        return `${schedule.date} ${schedule.time}`
    }
    if (schedule.kind === 'cron') {
        const cron = String(schedule.cron ?? '').trim()
        const weekly = /^(\d{1,2}) (\d{1,2}) \* \* ([0-6])$/.exec(cron)
        if (weekly) {
            const human = `${String(weekly[2]).padStart(2, '0')}:${String(weekly[1]).padStart(2, '0')}`
            return `每${WEEKDAY_NAMES[Number(weekly[3])]} ${human}`
        }
        const monthly = /^(\d{1,2}) (\d{1,2}) (\d{1,2}) \* \*$/.exec(cron)
        if (monthly) {
            const human = `${String(monthly[2]).padStart(2, '0')}:${String(monthly[1]).padStart(2, '0')}`
            return `每月 ${Number(monthly[3])} 日 ${human}`
        }
        return `按 cron「${cron}」`
    }
    return String(schedule.kind ?? '')
}

export function parseModelString(raw) {
    if (typeof raw !== 'string') {
        throw new Error('model 必须是 <providerID>/<modelID>')
    }
    const value = raw.trim()
    if (/\s/.test(value)) {
        throw new Error('model 不得包含空白字符')
    }
    const slashIndex = value.indexOf('/')
    if (slashIndex <= 0 || slashIndex === value.length - 1) {
        throw new Error('model 必须是 <providerID>/<modelID>')
    }
    return {
        raw: value,
        providerID: value.slice(0, slashIndex),
        modelID: value.slice(slashIndex + 1),
    }
}

function collectPlaceholders(text) {
    const result = new Set()
    PLACEHOLDER_RE.lastIndex = 0
    let match
    while ((match = PLACEHOLDER_RE.exec(text)) !== null) {
        result.add(match[1])
    }
    return [...result]
}

/**
 * 读取并校验共享模板目录（仅 `routines/*.md`，忽略 README.md 与子目录）。
 */
export function loadRoutineTemplates(templatesDir) {
    const errors = []
    const warnings = []
    const templates = new Map()
    const resolvedDir = path.resolve(templatesDir ?? '')

    if (!existsSync(resolvedDir) || !statSync(resolvedDir).isDirectory()) {
        errors.push(error('templates-dir-missing', templatesDir ?? '', `模板目录不存在：${templatesDir}`))
        return { ok: false, errors, warnings, templates }
    }

    const entries = readdirSync(resolvedDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && entry.name !== 'README.md')
        .sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of entries) {
        const filePath = path.join(resolvedDir, entry.name)
        const relPath = entry.name
        let raw
        try {
            raw = readUtf8File(filePath)
        } catch (readError) {
            errors.push(error('invalid-utf8', relPath, `无法按 UTF-8 读取：${readError.message}`))
            continue
        }
        if (raw.includes('\r')) {
            warnings.push(warning('crlf-line-endings', relPath, '文件包含 CRLF/CR 行尾，已按 LF 处理'))
        }
        const content = normalizeNewlines(raw)
        const frontmatter = parseFlatFrontmatter(content)
        if (!frontmatter.present) {
            errors.push(error('invalid-frontmatter', relPath, '模板缺少 YAML frontmatter'))
            continue
        }
        if (!frontmatter.valid) {
            errors.push(error('invalid-frontmatter', relPath, frontmatter.error ?? 'frontmatter 格式错误'))
            continue
        }
        const { data, body } = frontmatter
        const name = data.name?.trim()
        if (!name) {
            errors.push(error('missing-field', relPath, '模板 frontmatter 缺少 name'))
            continue
        }
        if (name !== path.basename(entry.name, '.md')) {
            errors.push(error('template-name-mismatch', relPath, `frontmatter name（${name}）与文件名不一致`))
        }
        if (templates.has(name)) {
            errors.push(error('duplicate-template', relPath, `模板 name 重复：${name}`))
        }
        if (!data.description?.trim()) {
            errors.push(error('missing-field', relPath, '模板 frontmatter 缺少 description'))
        }
        if (!data.version?.trim()) {
            errors.push(error('missing-field', relPath, '模板 frontmatter 缺少 version'))
        }
        const templateBody = body.trim()
        if (!templateBody) {
            errors.push(error('empty-template', relPath, '模板正文为空'))
            continue
        }
        if (!templateBody.includes('{{projectDiff}}')) {
            errors.push(error('missing-project-diff-anchor', relPath, '模板正文缺少 {{projectDiff}} 注入锚点'))
        }
        const hardcodedPath = detectHardcodedAbsolutePath(templateBody)
        if (hardcodedPath) {
            errors.push(error('hardcoded-path', relPath, `模板不得硬编码本机绝对路径（${hardcodedPath}；使用 {{projectPath}} 等参数）`))
        }
        const placeholders = collectPlaceholders(templateBody)
        const params = placeholders.filter((key) => !SYSTEM_PARAMETERS.includes(key))
        for (const param of params) {
            if (RESERVED_CONFIG_FIELDS.includes(param)) {
                errors.push(error('template-reserved-parameter', relPath, `模板参数名与保留字段冲突：${param}`))
            }
        }
        if (data.defaultSchedule) {
            try {
                parseScheduleSpec(data.defaultSchedule)
            } catch (scheduleError) {
                warnings.push(warning('invalid-default-schedule', relPath, `defaultSchedule 无法解析：${scheduleError.message}`))
            }
        }
        templates.set(name, {
            name,
            description: data.description?.trim() ?? '',
            version: data.version?.trim() ?? '',
            defaultSchedule: data.defaultSchedule?.trim(),
            body: templateBody,
            params,
            filePath,
            relPath,
        })
    }

    return { ok: errors.length === 0, errors, warnings, templates }
}

function parseOptionalBoolean(value, field) {
    if (value === undefined) {
        return undefined
    }
    if (value === 'true') {
        return true
    }
    if (value === 'false') {
        return false
    }
    throw new Error(`${field} 必须是 true 或 false`)
}

function parseOptionalPositiveInt(value, field) {
    if (value === undefined) {
        return undefined
    }
    if (!/^\d+$/.test(String(value).trim())) {
        throw new Error(`${field} 必须是正整数`)
    }
    const number = Number(value)
    if (!Number.isSafeInteger(number) || number <= 0) {
        throw new Error(`${field} 必须是正整数`)
    }
    return number
}

function renderTemplate(templateBody, values) {
    return templateBody.replace(PLACEHOLDER_RE, (match, key) => (
        Object.hasOwn(values, key) ? String(values[key]) : match
    )).trim()
}

/**
 * 读取并校验一个项目的 `.ai/routines/*.md` 差异配置，并渲染出完整 prompt。
 */
export function validateProjectRoutines({
    projectDir,
    configDir,
    templates,
}) {
    const errors = []
    const warnings = []
    const routines = []
    const resolvedProjectDir = path.resolve(projectDir ?? '')
    const resolvedConfigDir = configDir
        ? path.resolve(configDir)
        : path.join(resolvedProjectDir, '.ai', 'routines')

    if (!existsSync(resolvedProjectDir) || !statSync(resolvedProjectDir).isDirectory()) {
        errors.push(error('project-dir-missing', resolvedProjectDir, `项目目录不存在：${projectDir}`))
        return { ok: false, errors, warnings, routines }
    }
    if (!existsSync(resolvedConfigDir) || !statSync(resolvedConfigDir).isDirectory()) {
        errors.push(error('config-dir-missing', resolvedConfigDir, `routine 配置目录不存在：${resolvedConfigDir}`))
        return { ok: false, errors, warnings, routines }
    }

    const configDirReal = realpathSync(resolvedConfigDir)
    const entries = readdirSync(resolvedConfigDir, { withFileTypes: true })
        .filter((entry) => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith('.md') && entry.name !== 'README.md')
        .sort((a, b) => a.name.localeCompare(b.name))
    if (entries.length === 0) {
        errors.push(error('no-routine-configs', resolvedConfigDir, '未发现任何 .ai/routines/*.md 配置'))
        return { ok: false, errors, warnings, routines }
    }

    const taskNameSeen = new Map()
    const promptSeen = new Map()

    for (const entry of entries) {
        const filePath = path.join(resolvedConfigDir, entry.name)
        const relPath = path.relative(resolvedConfigDir, filePath).split(path.sep).join('/')
        let realFile
        try {
            realFile = realpathSync(filePath)
        } catch {
            errors.push(error('file-unreadable', relPath, '无法解析文件真实路径'))
            continue
        }
        const inside = path.relative(configDirReal, realFile)
        if (inside.startsWith('..') || path.isAbsolute(inside)) {
            errors.push(error('path-outside-project', relPath, '配置文件是指向配置目录之外的符号链接'))
            continue
        }
        let raw
        try {
            raw = readUtf8File(filePath)
        } catch (readError) {
            errors.push(error('invalid-utf8', relPath, `无法按 UTF-8 读取：${readError.message}`))
            continue
        }
        if (raw.includes('\r')) {
            warnings.push(warning('crlf-line-endings', relPath, '文件包含 CRLF/CR 行尾，已按 LF 处理'))
        }
        const content = normalizeNewlines(raw)
        const frontmatter = parseFlatFrontmatter(content)
        if (!frontmatter.present) {
            errors.push(error('invalid-frontmatter', relPath, '配置缺少 YAML frontmatter'))
            continue
        }
        if (!frontmatter.valid) {
            errors.push(error('invalid-frontmatter', relPath, frontmatter.error ?? 'frontmatter 格式错误'))
            continue
        }
        const { data } = frontmatter
        const routineName = data.routine?.trim()
        const fileStem = path.basename(entry.name, '.md')
        const effectiveRoutineName = routineName || fileStem
        if (!routineName) {
            errors.push(error('missing-field', relPath, 'frontmatter 缺少 routine'))
        } else if (routineName !== fileStem) {
            errors.push(error('routine-filename-mismatch', relPath, `routine（${routineName}）必须与文件名一致（${fileStem}）`))
        }

        const template = templates.get(effectiveRoutineName)
        if (!template) {
            errors.push(error('missing-template', relPath, `未找到共享模板：${effectiveRoutineName}`))
        }

        for (const [key, value] of Object.entries(data)) {
            if (!RESERVED_CONFIG_FIELDS.includes(key) && template && !template.params.includes(key)) {
                errors.push(error('unknown-parameter', relPath, `未知参数：${key}（模板 ${effectiveRoutineName} 未使用）`))
            }
            const pathHit = detectHardcodedAbsolutePath(String(value))
            if (pathHit) {
                errors.push(error('hardcoded-path', relPath, `字段 ${key} 不得硬编码本机绝对路径（${pathHit}）`))
            }
        }

        const taskName = data['task-name']?.trim()
        if (!taskName) {
            errors.push(error('missing-field', relPath, 'frontmatter 缺少 task-name'))
        } else if (taskName.length > OPENCHAMBER_LIMITS.maxTaskNameLength) {
            errors.push(error('task-name-too-long', relPath, `task-name 超过 ${OPENCHAMBER_LIMITS.maxTaskNameLength} 字符`))
        } else if (taskNameSeen.has(taskName)) {
            errors.push(error('duplicate-task-name', relPath, `task-name 重复：${taskName}（已由 ${taskNameSeen.get(taskName)} 使用）`))
        } else {
            taskNameSeen.set(taskName, relPath)
        }

        let enabled = true
        try {
            enabled = parseOptionalBoolean(data.enabled, 'enabled') ?? true
        } catch (enabledError) {
            errors.push(error('invalid-enabled', relPath, enabledError.message))
        }

        let allowSnippetSyntax = false
        try {
            allowSnippetSyntax = parseOptionalBoolean(data['allow-snippet-syntax'], 'allow-snippet-syntax') ?? false
        } catch (snippetError) {
            errors.push(error('invalid-allow-snippet-syntax', relPath, snippetError.message))
        }

        let model = null
        if (!data.model?.trim()) {
            errors.push(error('missing-field', relPath, 'frontmatter 缺少 model'))
        } else {
            try {
                model = parseModelString(data.model)
            } catch (modelError) {
                errors.push(error('invalid-model', relPath, modelError.message))
            }
        }

        let schedule = null
        let scheduleSpec = data.schedule?.trim()
        if (!scheduleSpec) {
            errors.push(error('missing-field', relPath, 'frontmatter 缺少 schedule'))
        } else {
            try {
                schedule = parseScheduleSpec(scheduleSpec)
            } catch (scheduleError) {
                errors.push(error('invalid-schedule', relPath, scheduleError.message))
            }
        }

        const timezone = data.timezone?.trim() || 'Asia/Shanghai'
        if (!validateTimezone(timezone)) {
            errors.push(error('invalid-timezone', relPath, `无效 IANA 时区：${timezone}`))
        }

        let timeGateMaxWait = 180
        try {
            timeGateMaxWait = parseOptionalPositiveInt(data['time-gate-max-wait-min'], 'time-gate-max-wait-min') ?? 180
            if (timeGateMaxWait > 1440) {
                errors.push(error('invalid-time-gate-max-wait', relPath, 'time-gate-max-wait-min 不得大于 1440'))
            }
        } catch (waitError) {
            errors.push(error('invalid-time-gate-max-wait', relPath, waitError.message))
        }

        let timeGate = data['time-gate']?.trim()
        if (timeGate && !TIME_PATTERN.test(timeGate)) {
            errors.push(error('invalid-time-gate', relPath, 'time-gate 必须是 HH:mm'))
            timeGate = undefined
        }
        const derivedGate = schedule ? deriveTimeGate(schedule) : null
        if (schedule) {
            if (!timeGate && !derivedGate) {
                errors.push(error('missing-time-gate', relPath, '无法从 schedule 推导时间闸门，请显式设置 time-gate'))
            }
            if (timeGate && derivedGate && timeGate !== derivedGate) {
                warnings.push(warning('time-gate-mismatch', relPath, `显式 time-gate（${timeGate}）与 schedule 推导时刻（${derivedGate}）不一致`))
            }
        }
        const effectiveTimeGate = timeGate || derivedGate || ''

        const parameters = {}
        if (template) {
            for (const param of template.params) {
                const value = data[param]
                if (value === undefined || !String(value).trim()) {
                    errors.push(error('missing-parameter', relPath, `缺少模板参数：${param}`))
                } else {
                    parameters[param] = String(value).trim()
                }
            }
        }

        const projectDiffBody = frontmatter.body.trim()
        if (!projectDiffBody) {
            warnings.push(warning('empty-project-diff', relPath, '项目差异正文为空（只使用共享模板与参数）'))
        }
        const diffPathHit = detectHardcodedAbsolutePath(projectDiffBody)
        if (diffPathHit) {
            errors.push(error('hardcoded-path', relPath, `项目差异正文不得硬编码本机绝对路径（${diffPathHit}；使用 {{projectPath}} 或相对路径）`))
        }

        let prompt = ''
        if (template && schedule && model) {
            const values = {
                projectPath: resolvedProjectDir,
                projectName: path.basename(resolvedProjectDir),
                scheduleLabel: describeScheduleLabel(schedule),
                timezone,
                timeGate: effectiveTimeGate,
                timeGateMaxWait,
                projectDiff: projectDiffBody,
                ...parameters,
            }
            const templatePlaceholders = collectPlaceholders(template.body)
            const unresolved = templatePlaceholders.filter((key) => !Object.hasOwn(values, key))
            if (unresolved.length > 0) {
                errors.push(error('unresolved-placeholder', relPath, `模板占位符未解析：${unresolved.map((item) => `{{${item}}}`).join(', ')}`))
            }
            prompt = renderTemplate(template.body, values)
            if (prompt.length > OPENCHAMBER_LIMITS.maxPromptLength) {
                errors.push(error('prompt-too-long', relPath, `渲染后的 prompt 超过 OpenChamber 上限 ${OPENCHAMBER_LIMITS.maxPromptLength} 字符（当前 ${prompt.length}）`))
            }
            const snippetTokens = [...new Set([...prompt.matchAll(SNIPPET_SYNTAX_RE)].map((match) => `#${match[1]}`))]
            if (snippetTokens.length > 0) {
                if (allowSnippetSyntax) {
                    warnings.push(warning('snippet-syntax-allowed', relPath, `prompt 含看似 snippet 的片段（已显式允许）：${snippetTokens.slice(0, 5).join(', ')}`))
                } else {
                    errors.push(error('snippet-syntax', relPath, `prompt 含看似 snippet 的片段：${snippetTokens.slice(0, 5).join(', ')}；OpenChamber 运行时可能展开同名 snippet，如确认无冲突请在 frontmatter 设置 allow-snippet-syntax: true`))
                }
            }
            if (prompt) {
                const digest = crypto.createHash('sha256').update(prompt).digest('hex')
                if (promptSeen.has(digest)) {
                    errors.push(error('duplicate-prompt', relPath, `渲染后的 prompt 与 ${promptSeen.get(digest)} 完全重复`))
                } else {
                    promptSeen.set(digest, relPath)
                }
            }
        }

        routines.push({
            routine: effectiveRoutineName,
            configPath: relPath,
            filePath,
            taskName: taskName ?? '',
            enabled,
            schedule: schedule ? withTimezone(schedule, timezone) : null,
            scheduleSpec: scheduleSpec ?? '',
            scheduleLabel: schedule ? describeScheduleLabel(schedule) : '',
            timezone,
            model,
            variant: data.variant?.trim() || undefined,
            agent: data.agent?.trim() || undefined,
            timeGate: effectiveTimeGate,
            timeGateMaxWait,
            parameters,
            projectDiff: projectDiffBody,
            prompt,
        })
    }

    return { ok: errors.length === 0, errors, warnings, routines }
}

export function stableStringify(value) {
    if (Array.isArray(value)) {
        return `[${value.map((item) => stableStringify(item)).join(',')}]`
    }
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
    }
    return JSON.stringify(value)
}

export function canonicalSchedule(schedule) {
    if (!schedule || typeof schedule !== 'object') {
        return null
    }
    const timezone = typeof schedule.timezone === 'string' ? schedule.timezone : ''
    if (schedule.kind === 'daily') {
        return { kind: 'daily', times: [...(schedule.times ?? [])].map(String).sort(), timezone }
    }
    if (schedule.kind === 'weekly') {
        return {
            kind: 'weekly',
            weekdays: [...(schedule.weekdays ?? [])].map(Number).sort((a, b) => a - b),
            times: [...(schedule.times ?? [])].map(String).sort(),
            timezone,
        }
    }
    if (schedule.kind === 'once') {
        return { kind: 'once', date: String(schedule.date ?? ''), time: String(schedule.time ?? ''), timezone }
    }
    if (schedule.kind === 'cron') {
        return { kind: 'cron', cron: String(schedule.cron ?? '').trim(), timezone }
    }
    return schedule
}

export function normalizeProjectPathForId(value) {
    return String(value).replace(/\\/g, '/').replace(/\/+$/g, '') || String(value)
}

export function createOpenChamberProjectId(projectPath) {
    const normalized = normalizeProjectPathForId(projectPath).trim()
    if (!normalized) {
        return ''
    }
    return `path_${Buffer.from(normalized, 'utf8').toString('base64url')}`
}

export function resolveOpenChamberProjectConfig(openchamberDir, projectPath) {
    const projectId = createOpenChamberProjectId(projectPath)
    const stem = projectId.length <= 200
        ? projectId
        : `path_sha256_${crypto.createHash('sha256').update(projectId, 'utf8').digest('hex')}`
    return {
        projectId,
        filePath: path.join(path.resolve(openchamberDir), 'projects', `${stem}.json`),
    }
}

export function readOpenChamberScheduledTasks(openchamberDir, projectPath) {
    const resolved = resolveOpenChamberProjectConfig(openchamberDir, projectPath)
    if (!existsSync(resolved.filePath)) {
        return { exists: false, projectId: resolved.projectId, filePath: resolved.filePath, tasks: [] }
    }
    let data
    try {
        data = JSON.parse(readFileSync(resolved.filePath, 'utf8'))
    } catch (parseError) {
        return {
            exists: true,
            projectId: resolved.projectId,
            filePath: resolved.filePath,
            tasks: [],
            error: `解析失败：${parseError.message}`,
        }
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.scheduledTasks)) {
        return {
            exists: true,
            projectId: resolved.projectId,
            filePath: resolved.filePath,
            tasks: [],
            error: 'scheduledTasks 缺失或不是数组',
        }
    }
    return {
        exists: true,
        projectId: resolved.projectId,
        filePath: resolved.filePath,
        tasks: data.scheduledTasks,
    }
}

export function desiredTaskFromRoutine(routine) {
    return {
        name: routine.taskName,
        enabled: routine.enabled,
        schedule: canonicalSchedule(routine.schedule),
        execution: {
            prompt: routine.prompt,
            providerID: routine.model?.providerID ?? '',
            modelID: routine.model?.modelID ?? '',
            variant: routine.variant ?? '',
            agent: routine.agent ?? '',
        },
    }
}

export function canonicalExistingTask(task) {
    const execution = task?.execution ?? {}
    return {
        name: String(task?.name ?? ''),
        enabled: task?.enabled !== false,
        schedule: canonicalSchedule(task?.schedule),
        execution: {
            prompt: String(execution.prompt ?? ''),
            providerID: String(execution.providerID ?? ''),
            modelID: String(execution.modelID ?? ''),
            variant: String(execution.variant ?? ''),
            agent: String(execution.agent ?? ''),
        },
    }
}

export function diffTaskFields(existingTask, desiredTask) {
    const existing = canonicalExistingTask(existingTask)
    const desired = canonicalExistingTask(desiredTask)
    const changed = []
    if (existing.name !== desired.name) {
        changed.push('name')
    }
    if (existing.enabled !== desired.enabled) {
        changed.push('enabled')
    }
    if (stableStringify(existing.schedule) !== stableStringify(desired.schedule)) {
        changed.push('schedule')
    }
    for (const key of ['prompt', 'providerID', 'modelID', 'variant', 'agent']) {
        if (existing.execution[key] !== desired.execution[key]) {
            changed.push(key === 'providerID' || key === 'modelID' ? 'model' : key)
        }
    }
    return [...new Set(changed)]
}

function scheduleCliArgs(schedule) {
    if (schedule.kind === 'daily') {
        return ['--daily', schedule.times[0]]
    }
    if (schedule.kind === 'weekly') {
        return ['--weekly', schedule.weekdays.join(','), '--time', schedule.times[0]]
    }
    if (schedule.kind === 'once') {
        return ['--once', schedule.date, '--time', schedule.time]
    }
    if (schedule.kind === 'cron') {
        return ['--cron', schedule.cron]
    }
    throw new Error(`不支持的 schedule kind：${schedule.kind}`)
}

export function buildPlanCommands({ projectDir, routine, action, existingTask, port, changedFields = [] }) {
    const portArgs = port ? ['--port', String(port)] : []
    const common = [
        '--dir', projectDir,
        ...portArgs,
    ]
    if (action === 'create') {
        const args = [
            'schedule', 'create',
            ...common,
            '--name', routine.taskName,
            '--prompt', routine.prompt,
            '--model', routine.model.raw,
            '--timezone', routine.timezone,
            ...scheduleCliArgs(routine.schedule),
        ]
        if (routine.variant) {
            args.push('--variant', routine.variant)
        }
        if (routine.agent) {
            args.push('--agent', routine.agent)
        }
        if (!routine.enabled) {
            args.push('--disabled')
        }
        args.push('--json')
        return [{ action: 'create', args }]
    }
    if (action === 'update') {
        const toggleNeeded = (existingTask.enabled !== false) !== routine.enabled
        const onlyEnabledChanged = changedFields.length === 1 && changedFields[0] === 'enabled'
        const commands = []
        if (!onlyEnabledChanged) {
            const args = [
                'schedule', 'update',
                ...common,
                '--task', existingTask.id,
                '--name', routine.taskName,
                '--prompt', routine.prompt,
                '--model', routine.model.raw,
                '--timezone', routine.timezone,
                ...scheduleCliArgs(routine.schedule),
            ]
            if (routine.variant !== undefined || existingTask.execution?.variant !== undefined) {
                args.push('--variant', routine.variant ?? '')
            }
            if (routine.agent !== undefined || existingTask.execution?.agent !== undefined) {
                args.push('--agent', routine.agent ?? '')
            }
            args.push('--json')
            commands.push({ action: 'update', args })
        }
        if (toggleNeeded) {
            commands.push({
                action: routine.enabled ? 'enable' : 'disable',
                args: ['schedule', routine.enabled ? 'enable' : 'disable', ...common, '--task', existingTask.id, '--json'],
            })
        }
        return commands
    }
    return []
}

function buildLineDiff(before, after) {
    const a = String(before ?? '').split('\n')
    const b = String(after ?? '').split('\n')
    const n = a.length
    const m = b.length
    if (n * m > 400_000) {
        return `--- existing\n+++ rendered\n-${a.join('\n-')}\n+${b.join('\n+')}`
    }
    const width = m + 1
    const dp = new Uint32Array((n + 1) * width)
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            dp[i * width + j] = a[i - 1] === b[j - 1]
                ? dp[(i - 1) * width + j - 1] + 1
                : Math.max(dp[(i - 1) * width + j], dp[i * width + j - 1])
        }
    }
    const lines = []
    let i = n
    let j = m
    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
            lines.push(` ${a[i - 1]}`)
            i--
            j--
        } else if (j > 0 && (i === 0 || dp[i * width + j - 1] >= dp[(i - 1) * width + j])) {
            lines.push(`+${b[j - 1]}`)
            j--
        } else {
            lines.push(`-${a[i - 1]}`)
            i--
        }
    }
    lines.reverse()
    return ['--- existing', '+++ rendered', ...lines].join('\n')
}

export function buildSyncPlan({
    projectDir,
    configDir,
    templatesDir,
    templates,
    openchamberDir,
    routineNames = [],
    port,
    existingTasks,
}) {
    const errors = []
    const warnings = []
    const resolvedProjectDir = path.resolve(projectDir ?? '')
    let templateCatalog
    if (templates instanceof Map) {
        templateCatalog = { ok: true, errors: [], warnings: [], templates }
    } else {
        templateCatalog = loadRoutineTemplates(templatesDir)
        errors.push(...templateCatalog.errors)
        warnings.push(...templateCatalog.warnings)
    }
    if (!templateCatalog.ok) {
        return { ok: false, errors, warnings, routines: [], plan: [] }
    }

    const validation = validateProjectRoutines({
        projectDir: resolvedProjectDir,
        configDir,
        templates: templateCatalog.templates,
    })
    errors.push(...validation.errors)
    warnings.push(...validation.warnings)
    if (!validation.ok) {
        return {
            ok: false,
            errors,
            warnings,
            routines: validation.routines,
            plan: [],
            projectDir: resolvedProjectDir,
        }
    }

    const routineFilter = routineNames.length > 0 ? new Set(routineNames) : null
    if (routineFilter) {
        for (const name of routineFilter) {
            if (!validation.routines.some((routine) => routine.routine === name)) {
                errors.push(error('routine-not-found', '', `项目未配置 routine：${name}`))
            }
        }
    }
    const selected = routineFilter
        ? validation.routines.filter((routine) => routineFilter.has(routine.routine))
        : validation.routines

    let existing
    if (Array.isArray(existingTasks)) {
        const configInfo = resolveOpenChamberProjectConfig(openchamberDir, resolvedProjectDir)
        existing = {
            exists: true,
            projectId: configInfo.projectId,
            filePath: configInfo.filePath,
            tasks: existingTasks,
            source: 'live-cli',
        }
    } else {
        existing = readOpenChamberScheduledTasks(openchamberDir, resolvedProjectDir)
    }
    if (existing.error) {
        errors.push(error('openchamber-config-invalid', existing.filePath, existing.error))
    }

    const plan = []
    const seenExistingIds = new Set()
    for (const routine of selected) {
        const matches = existing.tasks.filter((task) => task?.name === routine.taskName)
        if (matches.length > 1) {
            errors.push(error('duplicate-existing-task-name', existing.filePath, `现有 OpenChamber 任务名重复：${routine.taskName}`))
            continue
        }
        const existingTask = matches[0]
        const desiredTask = desiredTaskFromRoutine(routine)
        if (!existingTask) {
            const commands = buildPlanCommands({ projectDir: resolvedProjectDir, routine, action: 'create', port })
            plan.push({
                routine: routine.routine,
                configPath: routine.configPath,
                taskName: routine.taskName,
                action: 'create',
                existingId: null,
                changedFields: ['all'],
                promptDiff: '',
                desiredPrompt: routine.prompt,
                desiredSchedule: routine.schedule,
                commands,
            })
            continue
        }
        if (existingTask.loopFile) {
            errors.push(error('loop-task-managed-by-file', existing.filePath, `任务来自 loop 文件，不能通过 schedule 同步：${existingTask.id}`))
            continue
        }
        if (seenExistingIds.has(existingTask.id)) {
            errors.push(error('existing-task-conflict', existing.filePath, `多个 routine 映射到同一个现有任务：${existingTask.id}`))
            continue
        }
        seenExistingIds.add(existingTask.id)
        const changedFields = diffTaskFields(existingTask, desiredTask)
        if (changedFields.length === 0) {
            plan.push({
                routine: routine.routine,
                configPath: routine.configPath,
                taskName: routine.taskName,
                action: 'noop',
                existingId: existingTask.id,
                changedFields: [],
                promptDiff: '',
                desiredPrompt: routine.prompt,
                desiredSchedule: routine.schedule,
                commands: [],
            })
            continue
        }
        const promptDiff = changedFields.includes('prompt')
            ? buildLineDiff(existingTask.execution?.prompt ?? '', routine.prompt)
            : ''
        const commands = buildPlanCommands({
            projectDir: resolvedProjectDir,
            routine,
            action: 'update',
            existingTask,
            port,
            changedFields,
        })
        plan.push({
            routine: routine.routine,
            configPath: routine.configPath,
            taskName: routine.taskName,
            action: 'update',
            existingId: existingTask.id,
            changedFields,
            promptDiff,
            desiredPrompt: routine.prompt,
            desiredSchedule: routine.schedule,
            existingSchedule: existingTask.schedule,
            commands,
        })
    }

    return {
        ok: errors.length === 0,
        errors,
        warnings,
        projectDir: resolvedProjectDir,
        configDir: path.resolve(configDir ?? path.join(resolvedProjectDir, '.ai', 'routines')),
        existingFile: existing.filePath,
        existingProjectId: existing.projectId,
        existingSource: existing.source ?? 'disk-config',
        routines: validation.routines.map((routine) => ({
            routine: routine.routine,
            configPath: routine.configPath,
            taskName: routine.taskName,
            schedule: routine.schedule,
            scheduleLabel: routine.scheduleLabel,
            timeGate: routine.timeGate,
            promptChars: routine.prompt.length,
        })),
        plan,
    }
}

export function defaultRunCommand(bin, args) {
    return execFileSync(bin, args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 120_000,
        maxBuffer: 10 * 1024 * 1024,
    })
}

export function parseOpenChamberScheduleListOutput(stdout) {
    let data
    try {
        data = JSON.parse(String(stdout ?? '').trim())
    } catch (parseError) {
        throw new Error(`无法解析 OpenChamber schedule list 输出：${parseError.message}`)
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) {
        throw new Error('OpenChamber schedule list 输出缺少 tasks 数组')
    }
    return data.tasks
}

export function executeSyncPlan({
    plan,
    openchamberBin = 'openchamber',
    runCommand = defaultRunCommand,
}) {
    const executed = []
    for (const entry of plan) {
        for (const command of entry.commands ?? []) {
            try {
                const output = runCommand(openchamberBin, command.args)
                executed.push({
                    routine: entry.routine,
                    action: command.action,
                    args: command.args,
                    output: typeof output === 'string' ? output.trim() : output,
                    ok: true,
                })
            } catch (commandError) {
                const output = commandError?.stdout || commandError?.stderr || commandError?.message || String(commandError)
                return {
                    ok: false,
                    executed: [...executed, {
                        routine: entry.routine,
                        action: command.action,
                        args: command.args,
                        output: String(output).trim(),
                        ok: false,
                    }],
                    error: `OpenChamber CLI 执行失败：${String(output).trim()}；失败前已成功 ${executed.length} 条命令，修复后请重新运行 --dry-run 核对剩余计划。`,
                }
            }
        }
    }
    return { ok: true, executed }
}
