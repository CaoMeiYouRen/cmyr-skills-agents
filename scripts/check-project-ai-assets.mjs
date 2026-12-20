#!/usr/bin/env node

/**
 * check-project-ai-assets.mjs
 *
 * 校验下游项目的 AI 资产是否符合「上游 canonical + 全局安装 + 项目覆盖层」单一来源模型：
 * 1. 项目本地 `.github/skills|agents`（及根目录 `skills|agents`）不得 vendor canonical 技能 / agent，
 *    也不得保留已弃用的 canonical 本地副本；项目特有资产允许保留。
 * 2. agent 扫描额外的 `.opencode/agents`、`.claude/agents`、`.agents/agents`：按 frontmatter `name`
 *    计算 agent id，检测 canonical id 不一致、全局/项目同 id 冲突、同 scope 重复 id、非 agent Markdown
 *    （含 `.rationale` 误入）与符号链接/路径逃逸；项目保留完整 canonical 本地副本需登记
 *    `.ai/overrides/agents/<name>.md` 的 `allow-local-copy: true`。
 * 3. `.ai/overrides/{skills,agents}/<name>.md` 必须指向 canonical 或项目本地资产；
 *    frontmatter（name / upstream / scope / allow-local-copy）若存在须合法，缺失时告警；
 *    附属目录 `${name}/*.md` 必须被覆盖文件索引；覆盖文件不得疑似抄写核心条款。
 * 4. `.ai/manifest.json`（若存在）记录的文件哈希必须一致；来源 commit 落后时告警。
 * 5. 迁移后依赖的全局技能 / agent 缺失时给出安装提示（告警，不阻断 CI）。
 *
 * 只读检查，不修改项目文件，不自动安装全局资产。
 *
 * 用法：
 *   node scripts/check-project-ai-assets.mjs --project <path> [--project <path>]... [--json] [--strict]
 *
 * 参数：
 *   --project, -p <path>  项目根目录，可重复或逗号分隔
 *   --home <path>         用于检查全局目录的 home，默认当前用户 home
 *   --skip-global         跳过全局技能 / agent 安装检查（CI 推荐）
 *   --strict              把 warning 也视为失败（退出码 1）
 *   --json                输出 JSON
 *   --help, -h            显示帮助
 *
 * 退出码：0 通过；1 存在 error（或 --strict 下存在 warning）；2 参数或文件错误。
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { getGlobalAgentDirs, parseAgentFrontmatter } from './sync-agents.mjs'
import { diffSkillDirs, getGlobalSkillDirs } from './sync-skills.mjs'

const SKILL_ROOTS = ['.github/skills', 'skills']
const AGENT_ROOTS = ['.github/agents', 'agents']
const PLATFORM_AGENT_ROOTS = ['.opencode/agents', '.claude/agents', '.agents/agents']
const AGENT_FILE_SUFFIX = '.agent.md'
const MANIFEST_REL_PATH = '.ai/manifest.json'
const UPSTREAM_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{7,40}$/
const FRONTMATTER_FIELDS = ['name', 'upstream', 'scope']

function issue(code, severity, file, message) {
    return { code, severity, file, message }
}

function error(code, file, message) {
    return issue(code, 'error', file, message)
}

function warning(code, file, message) {
    return issue(code, 'warning', file, message)
}

function rel(projectDir, target) {
    return path.relative(projectDir, target).split(path.sep).join('/')
}

function isDirectoryDir(target) {
    try {
        return statSync(target).isDirectory()
    } catch {
        return false
    }
}

function isFileEntry(target) {
    try {
        return statSync(target).isFile()
    } catch {
        return false
    }
}

function listSubdirs(dir) {
    if (!existsSync(dir) || !isDirectoryDir(dir)) {
        return []
    }
    return readdirSync(dir, { withFileTypes: true })
        .map((entry) => ({ name: entry.name, path: path.join(dir, entry.name) }))
        .filter((entry) => isDirectoryDir(entry.path))
}

function collectLocalRoots(projectDir, relativeRoots) {
    const seen = new Set()
    const roots = []
    for (const relativeRoot of relativeRoots) {
        const absolute = path.join(projectDir, relativeRoot)
        if (!existsSync(absolute)) {
            continue
        }
        let realPath
        try {
            realPath = realpathSync(absolute)
        } catch {
            continue
        }
        if (seen.has(realPath)) {
            continue
        }
        seen.add(realPath)
        roots.push({ rel: relativeRoot, abs: absolute })
    }
    return roots
}

function readLocalAgentMetadata(filePath) {
    const content = readText(filePath)
    const frontmatter = parseAgentFrontmatter(content)
    const frontmatterName = frontmatter.present && frontmatter.valid && typeof frontmatter.data.name === 'string'
        ? frontmatter.data.name.trim()
        : ''
    const fallbackId = path.basename(filePath).replace(/\.md$/, '')
    return {
        frontmatterName,
        frontmatterPresent: frontmatter.present,
        frontmatterValid: frontmatter.present ? frontmatter.valid : true,
        agentId: frontmatterName || fallbackId,
    }
}

function collectAgentScanRoots(projectDir, errors) {
    let projectReal
    try {
        projectReal = realpathSync(projectDir)
    } catch {
        projectReal = path.resolve(projectDir)
    }
    const seen = new Set()
    const roots = []
    for (const relativeRoot of [...AGENT_ROOTS, ...PLATFORM_AGENT_ROOTS]) {
        const absolute = path.join(projectDir, relativeRoot)
        try {
            lstatSync(absolute)
        } catch {
            continue
        }
        let realPath
        try {
            realPath = realpathSync(absolute)
        } catch {
            errors.push(error('agent-root-unreadable', relativeRoot, `无法解析 agent 目录真实路径（符号链接可能损坏）：${relativeRoot}`))
            continue
        }
        const relativeToProject = path.relative(projectReal, realPath)
        if (relativeToProject === '..' || relativeToProject.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToProject)) {
            errors.push(error('agent-root-outside-project', relativeRoot, `agent 目录指向项目目录之外：${realPath}`))
            continue
        }
        if (!isDirectoryDir(absolute)) {
            errors.push(error('agent-root-not-directory', relativeRoot, `agent 目录不是目录：${relativeRoot}`))
            continue
        }
        if (seen.has(realPath)) {
            continue
        }
        seen.add(realPath)
        roots.push({ rel: relativeRoot, abs: absolute, realPath })
    }
    return { roots, projectReal }
}

function collectAgentMarkdownFiles(rootAbs, projectReal, errors, projectDir) {
    const files = []
    const visitedDirs = new Set()
    const walk = (dir) => {
        let dirReal
        try {
            dirReal = realpathSync(dir)
        } catch {
            errors.push(error('agent-dir-unreadable', rel(projectDir, dir), '无法解析 agent 子目录真实路径（符号链接可能损坏）'))
            return
        }
        if (visitedDirs.has(dirReal)) {
            return
        }
        visitedDirs.add(dirReal)
        const dirRelativeToProject = path.relative(projectReal, dirReal)
        if (dirRelativeToProject === '..' || dirRelativeToProject.startsWith(`..${path.sep}`) || path.isAbsolute(dirRelativeToProject)) {
            errors.push(error('agent-path-outside-project', rel(projectDir, dir), `agent 目录指向项目目录之外：${dirReal}`))
            return
        }

        let entries
        try {
            entries = readdirSync(dir, { withFileTypes: true })
        } catch (readError) {
            errors.push(error('agent-dir-unreadable', rel(projectDir, dir), `无法读取 agent 目录：${readError.message}`))
            return
        }
        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name)
            if (entry.isSymbolicLink() && !existsSync(fullPath)) {
                errors.push(error('agent-entry-unreadable', rel(projectDir, fullPath), 'agent 目录内存在损坏的符号链接'))
                continue
            }
            if (isDirectoryDir(fullPath)) {
                walk(fullPath)
                continue
            }
            if (!entry.name.endsWith('.md')) {
                continue
            }
            if (!isFileEntry(fullPath)) {
                continue
            }
            let realPath
            try {
                realPath = realpathSync(fullPath)
            } catch {
                errors.push(error('agent-file-unreadable', rel(projectDir, fullPath), '无法解析 agent 文件真实路径'))
                continue
            }
            const relativeToProject = path.relative(projectReal, realPath)
            if (relativeToProject === '..' || relativeToProject.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToProject)) {
                errors.push(error('agent-file-outside-project', rel(projectDir, fullPath), `agent 文件指向项目目录之外：${realPath}`))
                continue
            }
            files.push({ path: fullPath, realPath, relativeToRoot: path.relative(rootAbs, fullPath).split(path.sep).join('/') })
        }
    }
    walk(rootAbs)
    return files
}

function readAgentAllowlist(projectDir) {
    const allowlist = new Map()
    const dir = path.join(projectDir, '.ai', 'overrides', 'agents')
    if (!existsSync(dir) || !isDirectoryDir(dir)) {
        return allowlist
    }
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.name.endsWith('.md') || !isFileEntry(path.join(dir, entry.name))) {
            continue
        }
        const absolute = path.join(dir, entry.name)
        const frontmatter = parseOverrideFrontmatter(readText(absolute))
        if (frontmatter.present && frontmatter.valid && frontmatter.data['allow-local-copy'] === 'true') {
            allowlist.set(entry.name.slice(0, -'.md'.length), rel(projectDir, absolute))
        }
    }
    return allowlist
}

function listMarkdownFiles(dir) {
    if (!existsSync(dir) || !isDirectoryDir(dir)) {
        return []
    }
    const files = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) {
            files.push(...listMarkdownFiles(fullPath))
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
            files.push(fullPath)
        }
    }
    return files
}

function readText(filePath) {
    try {
        return readFileSync(filePath, 'utf8')
    } catch {
        return ''
    }
}

export function loadCanonical(repoRoot) {
    const manifestPath = path.join(repoRoot, 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const skills = new Set((manifest.skills ?? []).map((skill) => skill.name))
    const agents = new Set(manifest.agents ?? [])
    const deprecatedSkills = new Set(manifest.deprecated?.skills ?? [])
    const deprecatedAgents = new Set(manifest.deprecated?.agents ?? [])
    const activeSkills = new Set([...skills].filter((name) => !deprecatedSkills.has(name)))
    const activeAgents = new Set([...agents].filter((name) => !deprecatedAgents.has(name)))
    const l0Selection = manifest.l0Selection ?? {}
    const agentsDir = path.join(repoRoot, 'agents')
    const agentIds = new Map()
    const agentIdOwners = new Map()
    for (const name of agents) {
        const filePath = path.join(agentsDir, `${name}${AGENT_FILE_SUFFIX}`)
        let frontmatterName = ''
        if (existsSync(filePath)) {
            const frontmatter = parseOverrideFrontmatter(readText(filePath))
            if (frontmatter.present && frontmatter.valid && typeof frontmatter.data.name === 'string') {
                frontmatterName = frontmatter.data.name.trim()
            }
        }
        const id = frontmatterName || `${name}.agent`
        agentIds.set(name, { id, frontmatterName: frontmatterName || null, file: filePath })
        const owners = agentIdOwners.get(id) ?? []
        owners.push(name)
        agentIdOwners.set(id, owners)
    }
    const activeAgentIds = new Map(
        [...activeAgents].map((name) => [name, agentIds.get(name)?.id ?? name]),
    )
    const activeAgentIdToSlug = new Map([...activeAgentIds.entries()].map(([slug, id]) => [id, slug]))
    const duplicateAgentIds = [...agentIdOwners.entries()].filter(([, owners]) => owners.length > 1)
    return {
        repoRoot,
        manifest,
        skills,
        agents,
        deprecatedSkills,
        deprecatedAgents,
        activeSkills,
        activeAgents,
        agentIds,
        activeAgentIds,
        activeAgentIdToSlug,
        duplicateAgentIds,
        l0Skills: new Set(l0Selection.skills ?? []),
        l0Agents: new Set(l0Selection.agents ?? []),
        skillsDir: path.join(repoRoot, 'skills'),
        agentsDir,
    }
}

/**
 * 解析覆盖文件的最小 frontmatter。无 frontmatter 返回 present:false；
 * 有起始 `---` 但缺少闭合时返回 valid:false。
 */
export function parseOverrideFrontmatter(content) {
    const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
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
        const match = /^\s+/.test(rawLine) ? null : /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
        if (!match) {
            return {
                present: true,
                valid: false,
                data,
                body: '',
                error: `frontmatter 仅支持平铺 key: value，无法解析第 ${i + 1} 行：${line.slice(0, 60)}`,
            }
        }
        const [, key, rawValue] = match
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

function collectComparableLines(text) {
    return new Set(
        text
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length >= 24 && !line.startsWith('#') && !line.startsWith('|') && !line.startsWith('>') && !line.startsWith('---')),
    )
}

function countDuplicatedCoreLines(body, canonicalText) {
    const canonicalLines = collectComparableLines(canonicalText)
    let count = 0
    for (const line of collectComparableLines(body)) {
        if (canonicalLines.has(line)) {
            count++
        }
    }
    return count
}

function scanLocalAssets(projectDir, canonical, errors, warnings, agentAllowlist = new Map()) {
    const vendored = { skills: [], agents: [] }
    const localOnly = { skills: [], agents: [] }

    for (const root of collectLocalRoots(projectDir, SKILL_ROOTS)) {
        for (const entry of listSubdirs(root.abs)) {
            const name = entry.name
            const relPath = rel(projectDir, entry.path)
            if (canonical.skills.has(name)) {
                if (canonical.deprecatedSkills.has(name)) {
                    errors.push(error('deprecated-skill-vendored', relPath, `本地保留已弃用 canonical 技能：${name}；迁移到替代能力后删除本地副本`))
                    vendored.skills.push({ name, path: relPath, match: 'deprecated' })
                    continue
                }
                const canonicalDir = path.join(canonical.skillsDir, name)
                let match = 'unknown'
                let changedFiles = 0
                if (existsSync(canonicalDir)) {
                    const diff = diffSkillDirs(canonicalDir, entry.path)
                    match = diff.status === 'ok' ? 'exact' : 'drifted'
                    changedFiles = diff.changedFiles.length
                }
                const detail = match === 'exact' ? '与上游完全一致' : `与上游存在差异（${changedFiles} 个文件）`
                errors.push(error('vendored-canonical-skill', relPath, `canonical 技能不得在项目内 vendor：${name}（${detail}）；删除本地副本并改用全局安装 + .ai/overrides/skills/${name}.md`))
                vendored.skills.push({ name, path: relPath, match, changedFiles })
            } else {
                if (!existsSync(path.join(entry.path, 'SKILL.md'))) {
                    warnings.push(warning('local-skill-missing-entry', relPath, `项目本地技能缺少 SKILL.md：${name}`))
                }
                localOnly.skills.push({ name, path: relPath })
            }
        }
    }

    const { roots: agentRoots, projectReal } = collectAgentScanRoots(projectDir, errors)
    const seenAgentIds = new Map()

    for (const root of agentRoots) {
        const markdownFiles = collectAgentMarkdownFiles(root.abs, projectReal, errors, projectDir)
        for (const markdown of markdownFiles) {
            const relPath = rel(projectDir, markdown.path)
            const topLevel = !markdown.relativeToRoot.includes('/')
            if (!topLevel || !markdown.path.endsWith(AGENT_FILE_SUFFIX)) {
                errors.push(error('non-agent-markdown-in-agent-dir', relPath, `agent 目录中的 Markdown 会被 OpenCode 当作 agent 加载：${markdown.relativeToRoot}（仅允许顶层 *.agent.md；.rationale 等非 agent 文件不得放在此目录）`))
                continue
            }
            const name = path.basename(markdown.path).slice(0, -AGENT_FILE_SUFFIX.length)
            const metadata = readLocalAgentMetadata(markdown.path)
            if (metadata.frontmatterPresent && !metadata.frontmatterValid) {
                errors.push(error('agent-invalid-frontmatter', relPath, 'agent frontmatter 格式错误'))
            }
            const duplicateOf = seenAgentIds.get(metadata.agentId)
            if (duplicateOf) {
                errors.push(error('duplicate-local-agent-id', relPath, `同 scope agent id 重复：${metadata.agentId}（已由 ${duplicateOf} 使用；OpenCode 以 frontmatter name 作为 agent id）`))
            } else {
                seenAgentIds.set(metadata.agentId, relPath)
            }

            if (canonical.agents.has(name)) {
                if (canonical.deprecatedAgents.has(name)) {
                    errors.push(error('deprecated-agent-vendored', relPath, `本地保留已弃用 canonical agent：${name}；迁移到替代角色后删除本地副本`))
                    vendored.agents.push({ name, path: relPath, match: 'deprecated', agentId: metadata.agentId })
                    continue
                }
                const canonicalMeta = canonical.agentIds.get(name)
                const canonicalId = canonicalMeta?.id ?? name
                if (canonicalMeta?.frontmatterName && metadata.agentId !== canonicalId) {
                    errors.push(error('canonical-agent-id-mismatch', relPath, `canonical agent ${name} 的 agent id/frontmatter name（${metadata.agentId}）与统一值（${canonicalId}）不一致`))
                }
                const canonicalFile = path.join(canonical.agentsDir, `${name}${AGENT_FILE_SUFFIX}`)
                let match = 'unknown'
                if (existsSync(canonicalFile)) {
                    try {
                        match = readFileSync(canonicalFile).equals(readFileSync(markdown.path)) ? 'exact' : 'drifted'
                    } catch {
                        match = 'unknown'
                    }
                }
                const allowlisted = match !== 'exact' && agentAllowlist.has(name)
                if (match === 'exact') {
                    errors.push(error('vendored-canonical-agent', relPath, `canonical agent 不得在项目内 vendor：${name}（与上游完全一致）；删除本地副本并改用全局安装 + .ai/overrides/agents/${name}.md`))
                } else if (allowlisted) {
                    warnings.push(warning('canonical-agent-local-override-registered', relPath, `项目保留 canonical agent 的完整本地覆盖（已登记 allow-local-copy）：${name}；项目级会覆盖全局 canonical`))
                } else {
                    errors.push(error('vendored-canonical-agent', relPath, `canonical agent 不得在项目内 vendor：${name}（与上游存在差异）；删除本地副本并改用全局安装 + .ai/overrides/agents/${name}.md；如确需保留完整本地覆盖，请在 .ai/overrides/agents/${name}.md 登记 allow-local-copy: true`))
                }
                vendored.agents.push({
                    name,
                    path: relPath,
                    match,
                    agentId: metadata.agentId,
                    canonicalId,
                    allowlisted,
                })
            } else {
                const collidesGlobalSlug = canonical.activeAgentIdToSlug.get(metadata.agentId)
                if (collidesGlobalSlug) {
                    const allowlisted = agentAllowlist.has(name)
                    if (allowlisted) {
                        warnings.push(warning('global-agent-id-conflict-registered', relPath, `项目 agent ${name}（id：${metadata.agentId}）与全局 canonical ${collidesGlobalSlug} 同 id，已登记 allow-local-copy`))
                    } else {
                        errors.push(error('global-agent-id-conflict', relPath, `项目 agent ${name} 的 id（${metadata.agentId}）与全局 canonical ${collidesGlobalSlug} 冲突；请改名或在 .ai/overrides/agents/${name}.md 登记 allow-local-copy: true`))
                    }
                }
                localOnly.agents.push({ name, path: relPath, agentId: metadata.agentId })
            }
        }
    }

    return { vendored, localOnly }
}

function scanOverrides(projectDir, canonical, localOnly, vendored, errors, warnings) {
    const result = { skills: [], agents: [] }

    for (const kind of ['skills', 'agents']) {
        const baseRel = `.ai/overrides/${kind}`
        const baseAbs = path.join(projectDir, baseRel)
        if (!existsSync(baseAbs) || !isDirectoryDir(baseAbs)) {
            continue
        }

        const entries = readdirSync(baseAbs, { withFileTypes: true })
        const files = new Map()
        const companionDirs = []
        for (const entry of entries) {
            const absolute = path.join(baseAbs, entry.name)
            if (entry.name.endsWith('.md') && isFileEntry(absolute)) {
                files.set(entry.name.slice(0, -'.md'.length), absolute)
            } else if (isDirectoryDir(absolute)) {
                companionDirs.push({ name: entry.name, path: absolute })
            }
        }

        for (const dir of companionDirs) {
            if (!files.has(dir.name)) {
                errors.push(error('orphan-override-dir', rel(projectDir, dir.path), `overrides 附属目录缺少同名覆盖文件：${baseRel}/${dir.name}.md`))
            }
        }

        const localNames = new Set((kind === 'skills' ? localOnly.skills : localOnly.agents).map((item) => item.name))
        const vendoredNames = new Set(
            (kind === 'skills' ? vendored.skills : vendored.agents)
                .filter((item) => item.match !== 'deprecated')
                .map((item) => item.name),
        )
        const canonicalActive = kind === 'skills' ? canonical.activeSkills : canonical.activeAgents
        const canonicalDeprecated = kind === 'skills' ? canonical.deprecatedSkills : canonical.deprecatedAgents

        for (const name of [...files.keys()].sort()) {
            const absolute = files.get(name)
            const relPath = rel(projectDir, absolute)
            const content = readText(absolute)
            const isActiveCanonical = canonicalActive.has(name)
            const isDeprecatedCanonical = canonicalDeprecated.has(name)

            if (isDeprecatedCanonical) {
                errors.push(error('override-target-deprecated', relPath, `override 目标已弃用：${name}`))
            } else if (!isActiveCanonical && !localNames.has(name)) {
                errors.push(error('override-target-missing', relPath, `override 目标不存在于 canonical 或项目本地资产：${name}`))
            }

            if (isActiveCanonical && vendoredNames.has(name)) {
                const assetLabel = kind === 'skills' ? '技能' : 'agent'
                warnings.push(warning('override-shadowed-by-vendored-copy', relPath, `已有 override，但项目仍保留本地${assetLabel}副本；工具可能优先加载本地副本而忽略覆盖`))
            }

            const frontmatter = parseOverrideFrontmatter(content)
            if (frontmatter.present) {
                if (!frontmatter.valid) {
                    errors.push(error('override-invalid-frontmatter', relPath, frontmatter.error ?? 'frontmatter 格式错误'))
                } else {
                    const { data } = frontmatter
                    const missing = FRONTMATTER_FIELDS.filter((field) => !data[field])
                    if (missing.length > 0) {
                        warnings.push(warning('override-frontmatter-incomplete', relPath, `frontmatter 缺少字段：${missing.join(', ')}`))
                    }
                    if (data.name && data.name !== name) {
                        errors.push(error('override-name-mismatch', relPath, `frontmatter name（${data.name}）与文件名不一致（期望 ${name}）`))
                    }
                    if (data.scope && data.scope !== 'project') {
                        errors.push(error('override-invalid-scope', relPath, `frontmatter scope 必须为 project（当前 ${data.scope}）`))
                    }
                    if (data.upstream && !UPSTREAM_RE.test(data.upstream)) {
                        errors.push(error('override-invalid-upstream', relPath, `frontmatter upstream 必须为 <owner>/<repo>@<commit>（当前 ${data.upstream}）`))
                    }
                    if (data['allow-local-copy'] !== undefined) {
                        if (!['true', 'false'].includes(data['allow-local-copy'])) {
                            errors.push(error('override-invalid-allow-local-copy', relPath, `frontmatter allow-local-copy 必须为 true 或 false（当前 ${data['allow-local-copy']}）`))
                        } else if (data['allow-local-copy'] === 'true' && kind !== 'agents') {
                            errors.push(error('override-allow-local-copy-only-for-agents', relPath, 'allow-local-copy 仅适用于 agents 覆盖文件'))
                        }
                    }
                }
            } else {
                warnings.push(warning('override-missing-frontmatter', relPath, '建议添加 name / upstream / scope: project frontmatter，钉定覆盖基于的上游基线'))
            }

            const frontmatterUsable = !frontmatter.present || frontmatter.valid
            const body = frontmatter.present && frontmatter.valid ? frontmatter.body : (frontmatter.present ? '' : content)
            if (frontmatterUsable && !body.trim()) {
                errors.push(error('override-empty', relPath, '覆盖文件正文为空（只写项目差异）'))
            }

            if (isActiveCanonical) {
                const canonicalFile = kind === 'skills'
                    ? path.join(canonical.skillsDir, name, 'SKILL.md')
                    : path.join(canonical.agentsDir, `${name}${AGENT_FILE_SUFFIX}`)
                if (existsSync(canonicalFile)) {
                    const canonicalText = readText(canonicalFile)
                    const anchor = `.ai/overrides/${kind}/${name}.md`
                    if (!canonicalText.includes(anchor)) {
                        warnings.push(warning('canonical-missing-override-anchor', relPath, `canonical 未声明覆盖锚点 ${anchor}，执行者可能不会加载该覆盖文件`))
                    }
                    const duplicateLines = countDuplicatedCoreLines(body, canonicalText)
                    if (duplicateLines >= 5) {
                        warnings.push(warning('override-duplicates-core', relPath, `覆盖文件有 ${duplicateLines} 行与 canonical 相同，疑似抄写核心条款（只写差异）`))
                    }
                }
            }

            const companionDir = companionDirs.find((dir) => dir.name === name)
            if (companionDir) {
                for (const markdownFile of listMarkdownFiles(companionDir.path)) {
                    const relativeInCompanion = path.relative(companionDir.path, markdownFile).split(path.sep).join('/')
                    const candidates = [`${name}/${relativeInCompanion}`, `./${name}/${relativeInCompanion}`]
                    if (!candidates.some((candidate) => content.includes(candidate))) {
                        errors.push(error('override-reference-not-indexed', relPath, `${name}/${relativeInCompanion} 未在覆盖文件中索引`))
                    }
                }
            }

            result[kind].push({
                name,
                path: relPath,
                frontmatter: frontmatter.present,
                bodyLines: body.split('\n').filter((line) => line.trim()).length,
            })
        }
    }

    return result
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hashFile(filePath) {
    return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function resolveManifestEntry(projectDir, relativePath) {
    if (typeof relativePath !== 'string' || !relativePath.trim()) {
        return null
    }
    const normalized = relativePath.replaceAll('\\', '/')
    if (
        normalized.startsWith('/')
        || /^[A-Za-z]:\//.test(normalized)
        || path.isAbsolute(relativePath)
        || path.win32.isAbsolute(relativePath)
    ) {
        return null
    }
    const absolute = path.resolve(projectDir, normalized)
    const withinProject = path.relative(projectDir, absolute)
    if (!withinProject || withinProject.startsWith('..') || path.isAbsolute(withinProject)) {
        return null
    }
    return { absolute, normalized }
}

function commitMatches(recorded, current) {
    const left = String(recorded).trim().toLowerCase()
    const right = String(current).trim().toLowerCase()
    if (!left || !right) {
        return true
    }
    return left === right || right.startsWith(left) || left.startsWith(right)
}

function checkManifest(projectDir, canonical, canonicalCommit, errors, warnings) {
    const manifestPath = path.join(projectDir, MANIFEST_REL_PATH)
    if (!existsSync(manifestPath)) {
        return { present: false }
    }

    let manifest
    try {
        manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch (parseError) {
        errors.push(error('manifest-invalid', MANIFEST_REL_PATH, `解析失败：${parseError.message}`))
        return { present: true, valid: false }
    }
    if (!isPlainObject(manifest)) {
        errors.push(error('manifest-invalid', MANIFEST_REL_PATH, 'manifest 根节点必须为对象'))
        return { present: true, valid: false }
    }

    let checked = 0
    const mismatches = []
    let hashes = {}
    if (manifest.hashes !== undefined) {
        if (!isPlainObject(manifest.hashes)) {
            errors.push(error('manifest-invalid', MANIFEST_REL_PATH, 'hashes 必须为路径到 sha256 的对象'))
        } else {
            hashes = manifest.hashes
        }
    }

    let realProjectDir = projectDir
    try {
        realProjectDir = realpathSync(projectDir)
    } catch {
        realProjectDir = projectDir
    }

    for (const [relativePath, expectedHash] of Object.entries(hashes)) {
        checked++
        const resolved = resolveManifestEntry(projectDir, relativePath)
        if (!resolved) {
            errors.push(error('manifest-invalid-path', relativePath, 'manifest 路径非法：必须是项目内的相对路径（拒绝绝对路径与 ..）'))
            mismatches.push(relativePath)
            continue
        }
        if (typeof expectedHash !== 'string' || !expectedHash.trim()) {
            errors.push(error('manifest-invalid-hash', resolved.normalized, 'manifest 哈希值必须为非空 sha256 字符串'))
            mismatches.push(resolved.normalized)
            continue
        }
        if (!existsSync(resolved.absolute)) {
            errors.push(error('manifest-file-missing', resolved.normalized, 'manifest 记录的文件不存在'))
            mismatches.push(resolved.normalized)
            continue
        }
        try {
            const realFile = realpathSync(resolved.absolute)
            const relativeReal = path.relative(realProjectDir, realFile)
            if (relativeReal.startsWith('..') || path.isAbsolute(relativeReal)) {
                errors.push(error('manifest-invalid-path', resolved.normalized, 'manifest 路径指向项目目录之外（符号链接逃逸）'))
                mismatches.push(resolved.normalized)
                continue
            }
            if (!statSync(resolved.absolute).isFile()) {
                errors.push(error('manifest-file-unreadable', resolved.normalized, 'manifest 记录的不是普通文件（目录或特殊文件）'))
                mismatches.push(resolved.normalized)
                continue
            }
            const actualHash = hashFile(resolved.absolute)
            if (actualHash !== expectedHash) {
                errors.push(error('manifest-hash-mismatch', resolved.normalized, `哈希不一致（期望 ${expectedHash.slice(0, 12)}…，实际 ${actualHash.slice(0, 12)}…）；快照被手工修改或未重新同步`))
                mismatches.push(resolved.normalized)
            }
        } catch (readError) {
            errors.push(error('manifest-file-unreadable', resolved.normalized, `无法读取文件：${readError.message}`))
            mismatches.push(resolved.normalized)
        }
    }

    let source = {}
    if (manifest.source !== undefined) {
        if (isPlainObject(manifest.source)) {
            source = manifest.source
        } else {
            errors.push(error('manifest-invalid', MANIFEST_REL_PATH, 'source 必须为对象'))
        }
    }
    if (source.commit && canonicalCommit && !commitMatches(source.commit, canonicalCommit)) {
        warnings.push(warning('manifest-source-stale', MANIFEST_REL_PATH, `来源 commit ${String(source.commit).slice(0, 12)} 落后于当前上游 ${canonicalCommit.slice(0, 12)}`))
    }

    let selection = {}
    if (manifest.l0Selection !== undefined) {
        if (isPlainObject(manifest.l0Selection)) {
            selection = manifest.l0Selection
        } else {
            errors.push(error('manifest-invalid', MANIFEST_REL_PATH, 'l0Selection 必须为对象'))
        }
    }
    for (const field of ['skills', 'agents']) {
        if (selection[field] !== undefined && !Array.isArray(selection[field])) {
            errors.push(error('manifest-invalid', MANIFEST_REL_PATH, `l0Selection.${field} 必须为数组`))
        }
    }
    const selectionSkills = Array.isArray(selection.skills) ? [...selection.skills].sort() : []
    const canonicalSkills = [...canonical.l0Skills].sort()
    if (selectionSkills.join(',') !== canonicalSkills.join(',')) {
        warnings.push(warning('manifest-selection-mismatch', MANIFEST_REL_PATH, `l0Selection.skills 与当前上游不一致（项目 ${selectionSkills.length} 个，上游 ${canonicalSkills.length} 个）`))
    }
    const selectionAgents = Array.isArray(selection.agents) ? [...selection.agents].sort() : []
    const canonicalAgents = [...canonical.l0Agents].sort()
    if (selectionAgents.join(',') !== canonicalAgents.join(',')) {
        warnings.push(warning('manifest-selection-mismatch', MANIFEST_REL_PATH, `l0Selection.agents 与当前上游不一致（项目 ${selectionAgents.length} 个，上游 ${canonicalAgents.length} 个）`))
    }

    return {
        present: true,
        valid: true,
        source,
        checked,
        mismatches,
    }
}

function checkGlobalInstall({ home, canonical, vendored, overrides, warnings }) {
    const requiredSkills = [...new Set([
        ...vendored.skills.filter((item) => item.match !== 'deprecated').map((item) => item.name),
        ...overrides.skills.map((item) => item.name),
    ])].filter((name) => canonical.activeSkills.has(name)).sort()
    const requiredAgents = [...new Set([
        ...vendored.agents.filter((item) => item.match !== 'deprecated').map((item) => item.name),
        ...overrides.agents.map((item) => item.name),
    ])].filter((name) => canonical.activeAgents.has(name)).sort()

    const global = {
        checked: true,
        requiredSkills,
        requiredAgents,
        skillDirs: [],
        agentDirs: [],
        missingSkills: [],
        missingAgents: [],
    }

    if (requiredSkills.length > 0) {
        const candidates = getGlobalSkillDirs(home)
        const existing = candidates.filter((dir) => existsSync(dir.path))
        global.skillDirs = existing.map((dir) => dir.path)
        if (existing.length === 0) {
            warnings.push(warning('global-skill-dir-missing', '', `未发现全局技能目录（候选：${candidates.map((dir) => dir.path).join(', ')}）；安装命令：node scripts/sync-skills.mjs --skill ${requiredSkills.join(',')} --all-targets`))
        } else {
            const missing = requiredSkills.filter((name) => !existing.some((dir) => existsSync(path.join(dir.path, name, 'SKILL.md'))))
            global.missingSkills = missing
            if (missing.length > 0) {
                warnings.push(warning('global-skill-missing', '', `全局技能目录缺少：${missing.join(', ')}；在 cmyr-skills-agents 执行 node scripts/sync-skills.mjs --skill ${missing.join(',')} --all-targets（需用户授权）`))
            }
        }
    }

    if (requiredAgents.length > 0) {
        const candidates = getGlobalAgentDirs(home)
        const existing = candidates.filter((dir) => existsSync(dir.path))
        global.agentDirs = existing.map((dir) => dir.path)
        if (existing.length === 0) {
            warnings.push(warning('global-agent-dir-missing', '', `未发现全局 agent 目录（候选：${candidates.map((dir) => dir.path).join(', ')}）；安装命令：node scripts/sync-agents.mjs --agent ${requiredAgents.join(',')} --all-targets`))
        } else {
            const missing = requiredAgents.filter((name) => !existing.some((dir) => existsSync(path.join(dir.path, `${name}${AGENT_FILE_SUFFIX}`))))
            global.missingAgents = missing
            if (missing.length > 0) {
                warnings.push(warning('global-agent-missing', '', `全局 agent 目录缺少：${missing.join(', ')}；在 cmyr-skills-agents 执行 node scripts/sync-agents.mjs --agent ${missing.join(',')} --all-targets（需用户授权）`))
            }
        }
    }

    return global
}

function getGitHead(repoRoot) {
    try {
        return execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim() || null
    } catch {
        return null
    }
}

export function checkProjectAiAssets({
    projectDir,
    repoRoot,
    home = homedir(),
    canonical,
    canonicalCommit,
    checkGlobal = true,
} = {}) {
    if (!projectDir) {
        throw new Error('缺少 projectDir')
    }
    const resolvedProjectDir = path.resolve(projectDir)
    if (!existsSync(resolvedProjectDir)) {
        throw new Error(`项目目录不存在：${projectDir}`)
    }
    const resolvedRepoRoot = repoRoot
        ? path.resolve(repoRoot)
        : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    const canonicalContext = canonical ?? loadCanonical(resolvedRepoRoot)
    const commit = canonicalCommit ?? getGitHead(resolvedRepoRoot)

    const errors = []
    const warnings = []
    for (const [agentId, owners] of canonicalContext.duplicateAgentIds ?? []) {
        errors.push(error('duplicate-canonical-agent-id', '', `canonical agent id 重复：${agentId}（${owners.join(', ')}）`))
    }
    const agentAllowlist = readAgentAllowlist(resolvedProjectDir)
    const { vendored, localOnly } = scanLocalAssets(resolvedProjectDir, canonicalContext, errors, warnings, agentAllowlist)
    const overrides = scanOverrides(resolvedProjectDir, canonicalContext, localOnly, vendored, errors, warnings)
    const manifest = checkManifest(resolvedProjectDir, canonicalContext, commit, errors, warnings)
    const global = checkGlobal
        ? checkGlobalInstall({ home, canonical: canonicalContext, vendored, overrides, warnings })
        : { checked: false }

    return {
        project: path.basename(resolvedProjectDir),
        directory: resolvedProjectDir,
        ok: errors.length === 0,
        errors,
        warnings,
        vendored,
        localOnly,
        overrides,
        manifest,
        global,
    }
}

function splitList(value) {
    if (!value) {
        return []
    }
    return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
}

function requireValue(argv, index, flag) {
    const value = argv[index]
    if (!value || value.startsWith('-')) {
        throw new Error(`${flag} 缺少参数值`)
    }
    return value
}

export function parseArgs(argv) {
    const options = {
        projects: [],
        home: homedir(),
        skipGlobal: false,
        strict: false,
        json: false,
        help: false,
    }
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (arg === '--project' || arg === '-p') {
            const value = requireValue(argv, ++i, arg)
            const projects = splitList(value)
            if (projects.length === 0) {
                throw new Error(`${arg} 缺少路径`)
            }
            options.projects.push(...projects)
        } else if (arg.startsWith('--project=')) {
            const projects = splitList(arg.slice('--project='.length))
            if (projects.length === 0) {
                throw new Error('--project 缺少路径')
            }
            options.projects.push(...projects)
        } else if (arg === '--home') {
            options.home = requireValue(argv, ++i, '--home')
        } else if (arg.startsWith('--home=')) {
            const homeValue = arg.slice('--home='.length)
            if (!homeValue) {
                throw new Error('--home 缺少路径')
            }
            options.home = homeValue
        } else if (arg === '--skip-global') {
            options.skipGlobal = true
        } else if (arg === '--strict') {
            options.strict = true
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
check-project-ai-assets.mjs — 校验项目 AI 资产是否符合 canonical + 全局 + 覆盖层模型

用法:
  node scripts/check-project-ai-assets.mjs --project <path> [options]

选项:
  --project, -p <path>  项目根目录，可重复或逗号分隔
  --home <path>         检查全局目录使用的 home，默认当前用户 home
  --skip-global         跳过全局技能 / agent 安装检查（CI 推荐）
  --strict              把 warning 也视为失败
  --json                输出 JSON
  --help, -h            显示帮助信息
`.trim()
}

function formatIssueLine(item) {
    const location = item.file ? ` ${item.file}` : ''
    const icon = item.severity === 'error' ? '✗' : '!'
    return `  ${icon} [${item.code}]${location}: ${item.message}`
}

function formatResult(result) {
    const lines = []
    for (const project of result.projects) {
        const icon = project.errors.length === 0 ? (project.warnings.length === 0 ? '✓' : '!') : '✗'
        lines.push(`${icon} ${project.project} (${project.directory}): ${project.errors.length} errors, ${project.warnings.length} warnings`)
        for (const item of project.errors) {
            lines.push(formatIssueLine(item))
        }
        for (const item of project.warnings) {
            lines.push(formatIssueLine(item))
        }
    }
    lines.push(`\n汇总：${result.summary.projects} 个项目，${result.summary.errors} errors，${result.summary.warnings} warnings`)
    return lines.join('\n')
}

export function runCli({
    args = process.argv.slice(2),
    repoRoot,
    home,
    log = console.log,
    errorLog = console.error,
} = {}) {
    let options
    try {
        options = parseArgs(args)
    } catch (cliError) {
        errorLog(`[check-project-ai-assets] ${cliError.message}`)
        return { exitCode: 2, result: null }
    }

    if (options.help) {
        log(printHelp())
        return { exitCode: 0, result: null }
    }
    if (options.projects.length === 0) {
        errorLog('用法：node scripts/check-project-ai-assets.mjs --project <path> [--json] [--strict]')
        return { exitCode: 2, result: null }
    }

    const missing = options.projects.filter((project) => !existsSync(path.resolve(project)))
    if (missing.length > 0) {
        errorLog(`项目目录不存在：${missing.join(', ')}`)
        return { exitCode: 2, result: null }
    }

    const resolvedRepoRoot = repoRoot
        ? path.resolve(repoRoot)
        : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

    let canonical
    try {
        canonical = loadCanonical(resolvedRepoRoot)
    } catch (loadError) {
        errorLog(`[check-project-ai-assets] 无法读取上游 manifest：${loadError.message}`)
        return { exitCode: 2, result: null }
    }

    const canonicalCommit = getGitHead(resolvedRepoRoot)
    let hadCrash = false
    const projects = options.projects.map((project) => {
        try {
            return checkProjectAiAssets({
                projectDir: project,
                repoRoot: resolvedRepoRoot,
                home: home ?? options.home,
                canonical,
                canonicalCommit,
                checkGlobal: !options.skipGlobal,
            })
        } catch (projectError) {
            hadCrash = true
            const resolvedProject = path.resolve(project)
            return {
                project: path.basename(resolvedProject),
                directory: resolvedProject,
                ok: false,
                errors: [error('project-check-failed', '', projectError.message)],
                warnings: [],
                vendored: { skills: [], agents: [] },
                localOnly: { skills: [], agents: [] },
                overrides: { skills: [], agents: [] },
                manifest: { present: false },
                global: { checked: false },
            }
        }
    })

    const totalErrors = projects.reduce((sum, project) => sum + project.errors.length, 0)
    const totalWarnings = projects.reduce((sum, project) => sum + project.warnings.length, 0)
    const ok = totalErrors === 0 && (!options.strict || totalWarnings === 0)
    const result = {
        ok,
        summary: {
            projects: projects.length,
            errors: totalErrors,
            warnings: totalWarnings,
            strict: options.strict,
        },
        projects,
    }

    if (options.json) {
        log(JSON.stringify(result, null, 2))
    } else {
        log(formatResult(result))
    }

    return { exitCode: hadCrash ? 2 : (ok ? 0 : 1), result }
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
