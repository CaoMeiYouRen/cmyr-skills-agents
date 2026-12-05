import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { checkGlobalSkills } from './check-global-skills.mjs'
import { diffSkillDirs } from './sync-skills.mjs'

function createSourceRepo() {
    const root = mkdtempSync(path.join(tmpdir(), 'check-global-skills-source-'))
    const skillDir = path.join(root, 'skills', 'security-guardian')
    mkdirSync(skillDir, { recursive: true })
    writeFileSync(path.join(skillDir, 'SKILL.md'), '# Security Guardian\n')
    writeFileSync(path.join(skillDir, 'notes.md'), 'v1\n')
    return { root, skillDir }
}

function createHome() {
    const home = mkdtempSync(path.join(tmpdir(), 'check-global-skills-home-'))
    mkdirSync(path.join(home, '.config', 'opencode', 'skills'), { recursive: true })
    return home
}

function cleanup(...paths) {
    for (const target of paths) {
        rmSync(target, { recursive: true, force: true })
    }
}

describe('diffSkillDirs', () => {
    it('目标缺失时返回 missing', () => {
        const { root, skillDir } = createSourceRepo()
        const result = diffSkillDirs(skillDir, path.join(root, 'missing'))
        expect(result.status).toBe('missing')
        cleanup(root)
    })

    it('内容一致时返回 ok', () => {
        const { root, skillDir } = createSourceRepo()
        const target = path.join(root, 'target')
        mkdirSync(target, { recursive: true })
        writeFileSync(path.join(target, 'SKILL.md'), '# Security Guardian\n')
        writeFileSync(path.join(target, 'notes.md'), 'v1\n')

        const result = diffSkillDirs(skillDir, target)
        expect(result.status).toBe('ok')
        cleanup(root)
    })

    it('内容不一致时返回 outdated', () => {
        const { root, skillDir } = createSourceRepo()
        const target = path.join(root, 'target')
        mkdirSync(target, { recursive: true })
        writeFileSync(path.join(target, 'SKILL.md'), '# Security Guardian\n')
        writeFileSync(path.join(target, 'notes.md'), 'v2\n')

        const result = diffSkillDirs(skillDir, target)
        expect(result.status).toBe('outdated')
        expect(result.changedFiles.some((file) => file.path === 'notes.md')).toBe(true)
        cleanup(root)
    })

    it('目标多出文件时返回 outdated', () => {
        const { root, skillDir } = createSourceRepo()
        const target = path.join(root, 'target')
        mkdirSync(target, { recursive: true })
        writeFileSync(path.join(target, 'SKILL.md'), '# Security Guardian\n')
        writeFileSync(path.join(target, 'notes.md'), 'v1\n')
        writeFileSync(path.join(target, 'stale.md'), 'stale\n')

        const result = diffSkillDirs(skillDir, target)
        expect(result.status).toBe('outdated')
        expect(result.changedFiles.some((file) => file.reason === 'extra-file')).toBe(true)
        cleanup(root)
    })
})

describe('checkGlobalSkills', () => {
    it('缺失时可安装并复检通过', () => {
        const { root, skillDir } = createSourceRepo()
        const home = createHome()
        const sourceDir = path.dirname(skillDir)
        const target = path.join(home, '.config', 'opencode', 'skills')

        const before = checkGlobalSkills({ sourceDir, home, skills: ['security-guardian'] })
        expect(before.ok).toBe(false)
        expect(before.results[0].status).toBe('missing')

        const installed = checkGlobalSkills({
            sourceDir,
            home,
            skills: ['security-guardian'],
            install: true,
        })
        expect(installed.ok).toBe(true)
        expect(installed.results[0].status).toBe('installed')

        const after = checkGlobalSkills({ sourceDir, home, skills: ['security-guardian'] })
        expect(after.ok).toBe(true)
        expect(after.results[0].status).toBe('ok')

        expect(target).toBeTruthy()
        cleanup(root, home)
    })

    it('安装时清理目标中的多余文件', () => {
        const { root, skillDir } = createSourceRepo()
        const home = createHome()
        const sourceDir = path.dirname(skillDir)
        const targetSkill = path.join(home, '.config', 'opencode', 'skills', 'security-guardian')
        mkdirSync(targetSkill, { recursive: true })
        writeFileSync(path.join(targetSkill, 'SKILL.md'), '# Security Guardian\n')
        writeFileSync(path.join(targetSkill, 'notes.md'), 'v1\n')
        writeFileSync(path.join(targetSkill, 'stale.md'), 'stale\n')

        const before = checkGlobalSkills({ sourceDir, home, skills: ['security-guardian'] })
        expect(before.ok).toBe(false)
        expect(before.results[0].status).toBe('outdated')

        const installed = checkGlobalSkills({
            sourceDir,
            home,
            skills: ['security-guardian'],
            install: true,
        })
        expect(installed.ok).toBe(true)

        const after = checkGlobalSkills({ sourceDir, home, skills: ['security-guardian'] })
        expect(after.ok).toBe(true)
        expect(after.results[0].status).toBe('ok')

        cleanup(root, home)
    })

    it('没有全局目录时返回 no-global-target', () => {
        const { root, skillDir } = createSourceRepo()
        const home = mkdtempSync(path.join(tmpdir(), 'check-global-skills-empty-home-'))
        const sourceDir = path.dirname(skillDir)

        const result = checkGlobalSkills({ sourceDir, home, skills: ['security-guardian'] })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('no-global-target')
        expect(result.candidates.length).toBeGreaterThan(0)

        cleanup(root, home)
    })

    it('源技能不存在时返回 missing-source-skill', () => {
        const { root, skillDir } = createSourceRepo()
        const home = createHome()
        const sourceDir = path.dirname(skillDir)

        const result = checkGlobalSkills({ sourceDir, home, skills: ['not-exists'] })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('missing-source-skill')

        cleanup(root, home)
    })
})
