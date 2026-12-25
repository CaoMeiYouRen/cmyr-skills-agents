import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { analyzeCommitMessage, BREAKING_REVIEW_PATTERN, run } from '../skills/conventional-committer/scripts/check-breaking-change.mjs'

const breakingMessage = `feat(api): 移除 v1 响应包装

- 响应体改为直接返回业务数据

Breaking-Review: owner 2026-11-21 approved
BREAKING CHANGE: 移除 { code, message, data } 包装，客户端需按新结构解析。`

describe('analyzeCommitMessage', () => {
    it('普通提交无需 Breaking-Review', () => {
        const result = analyzeCommitMessage('docs(readme): 更新说明')
        expect(result.valid).toBe(true)
        expect(result.isBreaking).toBe(false)
        expect(result.errors).toEqual([])
    })

    it('合法的 Breaking-Review + BREAKING CHANGE 通过', () => {
        const result = analyzeCommitMessage(breakingMessage)
        expect(result.valid).toBe(true)
        expect(result.isBreaking).toBe(true)
        expect(result.hasBreakingReview).toBe(true)
    })

    it('支持 approved-with-migration 与可选短哈希后缀', () => {
        const message = `feat!: 调整默认行为

Breaking-Review: owner 2026-11-21 approved-with-migration @abc1234
BREAKING CHANGE: 默认值改为 false，项目文档给出迁移路径。`
        expect(analyzeCommitMessage(message).valid).toBe(true)
    })

    it('破坏性标记缺少 Breaking-Review 时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

BREAKING CHANGE: 移除旧结构。`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors.some((error) => error.includes('缺少 Breaking-Review: 人工确认记录'))).toBe(true)
        expect(result.errors.some((error) => error.includes('AI 不得自行补写'))).toBe(true)
        expect(result.errors.some((error) => error.includes('请用户确认或改为非破坏性提交'))).toBe(true)
    })

    it('Breaking-Review 格式不合法时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

Breaking-Review: owner 2026-11-21 maybe
BREAKING CHANGE: 移除旧结构。`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors.some((error) => error.includes('格式不合法'))).toBe(true)
        expect(result.errors.some((error) => error.includes('AI 不得猜填、代填或改写'))).toBe(true)
    })

    it('Breaking-Review 位于 BREAKING CHANGE 之后时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

BREAKING CHANGE: 移除旧结构。
Breaking-Review: owner 2026-11-21 approved`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors).toContain('Breaking-Review: 必须位于第一个 BREAKING CHANGE: 之前')
    })

    it('header 含 ! 但缺少 BREAKING CHANGE footer 时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

Breaking-Review: owner 2026-11-21 approved`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors).toContain('header 含 ! 但缺少 BREAKING CHANGE: footer')
    })

    it('连字符 BREAKING-CHANGE 被拒绝', () => {
        const message = `feat(api): 移除 v1 包装

Breaking-Review: owner 2026-11-21 approved
BREAKING-CHANGE: 移除旧结构。`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.hasHyphenatedBreakingChange).toBe(true)
        expect(result.errors.some((error) => error.includes('BREAKING-CHANGE'))).toBe(true)
    })

    it('BREAKING CHANGE 描述为空时失败', () => {
        const message = `feat(api): 移除 v1 包装

Breaking-Review: owner 2026-11-21 approved
BREAKING CHANGE:   `
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors.some((error) => error.includes('描述为空'))).toBe(true)
    })

    it('确认人标识不能包含空格', () => {
        expect(BREAKING_REVIEW_PATTERN.test('owner name 2026-11-21 approved')).toBe(false)
    })

    it('可选短哈希后缀格式不合法时失败', () => {
        expect(BREAKING_REVIEW_PATTERN.test('owner 2026-11-21 approved @xyz')).toBe(false)
        expect(BREAKING_REVIEW_PATTERN.test('owner 2026-11-21 approved @abc123')).toBe(false)
    })

    it('revert 默认消息保留原 ! 主题时不按破坏性 header 处理', () => {
        const message = 'Revert "feat(api)!: 移除 v1 包装"\n\nThis reverts commit abcdef0.'
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(true)
        expect(result.hasBangHeader).toBe(false)
        expect(result.isBreaking).toBe(false)
    })

    it('scope 含冒号时仍识别 ! header', () => {
        const message = `feat(a:b)!: 调整行为

Breaking-Review: owner 2026-11-21 approved
BREAKING CHANGE: 调整行为。`
        const result = analyzeCommitMessage(message)
        expect(result.hasBangHeader).toBe(true)
        expect(result.valid).toBe(true)
    })

    it('空消息失败', () => {
        const result = analyzeCommitMessage('   \n')
        expect(result.valid).toBe(false)
        expect(result.errors).toContain('提交消息为空')
    })

    it('多条 Breaking-Review 中有一条不合法时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

Breaking-Review: owner 2026-11-21 approved
Breaking-Review: owner maybe
BREAKING CHANGE: 移除旧结构。`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors.some((error) => error.includes('格式不合法'))).toBe(true)
    })

    it('多条 Breaking-Review 中有一条位于 BREAKING CHANGE 之后时失败', () => {
        const message = `feat(api)!: 移除 v1 包装

Breaking-Review: owner 2026-11-21 approved
BREAKING CHANGE: 移除旧结构。
Breaking-Review: owner 2026-11-21 approved`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors).toContain('Breaking-Review: 必须位于第一个 BREAKING CHANGE: 之前')
    })

    it('仅含 BREAKING-CHANGE 时同时报告连字符与缺少人工确认', () => {
        const message = `feat(api): 移除 v1 包装

BREAKING-CHANGE: 移除旧结构。`
        const result = analyzeCommitMessage(message)
        expect(result.valid).toBe(false)
        expect(result.errors.some((error) => error.includes('BREAKING-CHANGE'))).toBe(true)
        expect(result.errors.some((error) => error.includes('缺少 Breaking-Review: 人工确认记录'))).toBe(true)
    })
})

describe('run', () => {
    it('校验通过返回 0', () => {
        expect(run(['--message', breakingMessage])).toBe(0)
    })

    it('校验失败返回 1', () => {
        expect(run(['--message', 'feat!: x\n\nBREAKING CHANGE: y'])).toBe(1)
    })

    it('支持从文件读取', () => {
        const dir = mkdtempSync(path.join(tmpdir(), 'check-breaking-change-'))
        const file = path.join(dir, 'COMMIT_EDITMSG')
        writeFileSync(file, breakingMessage)
        expect(run(['--file', file])).toBe(0)
    })

    it('支持从标准输入读取', () => {
        expect(run([], () => breakingMessage)).toBe(0)
    })

    it('--help 返回 0', () => {
        expect(run(['--help'])).toBe(0)
    })

    it('参数错误返回 2', () => {
        expect(run(['--unknown'])).toBe(2)
        expect(run(['--message'])).toBe(2)
        expect(run(['-m'])).toBe(2)
        expect(run(['--message', '--file'])).toBe(2)
        expect(run(['--file'])).toBe(2)
        expect(run(['-f'])).toBe(2)
        expect(run(['--message', breakingMessage, '--file', 'x'])).toBe(2)
        expect(run(['--file', '/nonexistent/COMMIT_EDITMSG'])).toBe(2)
    })
})
