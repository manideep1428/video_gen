'use client'

import React, { useState } from 'react'
import {
  SYSTEM_RULE_PRESETS,
  type SystemRulePreset,
  type CustomRule,
  type RuleCategory,
} from '@/lib/system-presets'
import {
  Check,
  Plus,
  Pencil,
  Trash2,
  X,
  Zap,
  Sparkles,
  Sliders,
  RotateCcw,
  Film,
  Camera,
  Palette,
  Bookmark,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface SystemRulesModalProps {
  isOpen: boolean
  onClose: () => void
  theme: 'dark' | 'light'
  activeRuleId: string
  isEnabled: boolean
  customRules: CustomRule[]
  activePromptText: string
  onSelectRule: (ruleId: string, promptText?: string) => void
  onToggleEnabled: (enabled: boolean) => void
  onSaveCustomRule: (rule: Omit<CustomRule, 'createdAt'>) => void
  onDeleteCustomRule: (id: string) => void
  onUpdateActivePromptText: (text: string) => void
}

/**
 * Modern iOS / Cyber tactile switch component
 */
export function TactileSwitch({
  checked,
  onChange,
  size = 'md',
  className,
}: {
  checked: boolean
  onChange: (val: boolean) => void
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const isSm = size === 'sm'
  const isLg = size === 'lg'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full transition-all duration-300 cursor-pointer focus:outline-none',
        isSm ? 'h-5 w-9 p-0.5' : isLg ? 'h-7 w-13 p-1' : 'h-6 w-11 p-0.5',
        checked
          ? 'bg-gradient-to-r from-amber-500 to-amber-400 shadow-[0_0_14px_rgba(217,119,6,0.45)] border border-amber-300/40'
          : 'bg-stone-800/80 hover:bg-stone-700/80 border border-white/10',
        className
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block rounded-full bg-white shadow-md transform transition-transform duration-300 ease-spring',
          isSm ? 'size-4' : isLg ? 'size-5' : 'size-5',
          checked
            ? isSm
              ? 'translate-x-4 bg-stone-950 shadow-amber-900/40'
              : isLg
              ? 'translate-x-6 bg-stone-950'
              : 'translate-x-5 bg-stone-950'
            : 'translate-x-0 bg-stone-400'
        )}
      />
    </button>
  )
}

export function SystemRulesModal({
  isOpen,
  onClose,
  theme,
  activeRuleId,
  isEnabled,
  customRules,
  activePromptText,
  onSelectRule,
  onToggleEnabled,
  onSaveCustomRule,
  onDeleteCustomRule,
  onUpdateActivePromptText,
}: SystemRulesModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<RuleCategory>('all')
  const [isCreatingCustom, setIsCreatingCustom] = useState(false)
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null)
  const [customFormName, setCustomFormName] = useState('')
  const [customFormBadge, setCustomFormBadge] = useState('')
  const [customFormDescription, setCustomFormDescription] = useState('')
  const [customFormPrompt, setCustomFormPrompt] = useState('')

  if (!isOpen) return null

  const handleStartCreateCustom = () => {
    setEditingCustomId(null)
    setCustomFormName('')
    setCustomFormBadge('CUSTOM')
    setCustomFormDescription('')
    setCustomFormPrompt(activePromptText || '')
    setIsCreatingCustom(true)
  }

  const handleStartEditCustom = (rule: CustomRule) => {
    setEditingCustomId(rule.id)
    setCustomFormName(rule.name)
    setCustomFormBadge(rule.badge)
    setCustomFormDescription(rule.description || '')
    setCustomFormPrompt(rule.prompt)
    setIsCreatingCustom(true)
  }

  const handleSaveCustom = () => {
    if (!customFormName.trim() || !customFormPrompt.trim()) return
    const id = editingCustomId || `custom-${Date.now()}`
    onSaveCustomRule({
      id,
      name: customFormName.trim(),
      badge: (customFormBadge || 'CUSTOM').trim().toUpperCase().slice(0, 8),
      description: customFormDescription.trim() || undefined,
      prompt: customFormPrompt.trim(),
    })
    setIsCreatingCustom(false)
    setEditingCustomId(null)
    onSelectRule(id, customFormPrompt.trim())
    if (!isEnabled) onToggleEnabled(true)
  }

  // Filtered preset rules
  const filteredPresets = SYSTEM_RULE_PRESETS.filter((p) => {
    if (selectedCategory === 'all') return true
    return p.category === selectedCategory
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className={cn(
          'relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border-2 shadow-2xl overflow-hidden font-sans transition-all',
          theme === 'dark'
            ? 'border-white/15 bg-[#101014] text-[#F4F0E9]'
            : 'border-black/15 bg-white text-[#0A0A0A]'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className={cn(
            'flex items-center justify-between px-5 py-4 border-b shrink-0',
            theme === 'dark' ? 'border-white/10 bg-[#141418]' : 'border-black/10 bg-[#FAF8F5]'
          )}
        >
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-500/5 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-xs">
              <Zap className="size-5 fill-amber-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-black tracking-tight">
                  MASTER SYSTEM RULES & DIRECTIVES
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 font-bold">
                  {SYSTEM_RULE_PRESETS.length} PRESETS + {customRules.length} CUSTOM
                </span>
              </div>
              <p className={cn('text-xs opacity-70 mt-0.5', theme === 'dark' ? 'text-stone-300' : 'text-stone-600')}>
                Injected on top of every user prompt for Video (Gemini Omni Flash) and Image models.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Global Master Switch */}
            <div
              className={cn(
                'flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-all',
                isEnabled
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : theme === 'dark'
                  ? 'border-white/10 bg-white/5'
                  : 'border-black/10 bg-black/5'
              )}
            >
              <span
                className={cn(
                  'text-[11px] font-mono font-bold flex items-center gap-1.5',
                  isEnabled ? 'text-amber-400' : 'text-stone-400'
                )}
              >
                <span
                  className={cn(
                    'size-2 rounded-full transition-all',
                    isEnabled ? 'bg-amber-400 animate-pulse shadow-[0_0_8px_#F59E0B]' : 'bg-stone-500'
                  )}
                />
                {isEnabled ? 'ACTIVE ON TOP' : 'RULE OFF'}
              </span>
              <TactileSwitch checked={isEnabled} onChange={onToggleEnabled} size="sm" />
            </div>

            <button
              type="button"
              onClick={onClose}
              className={cn(
                'p-1.5 rounded-lg border transition-colors cursor-pointer',
                theme === 'dark' ? 'border-white/10 hover:bg-white/10 text-stone-300' : 'border-black/10 hover:bg-black/5 text-stone-700'
              )}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs & Action Bar */}
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b font-mono text-xs shrink-0',
            theme === 'dark' ? 'border-white/10 bg-[#121216]' : 'border-black/10 bg-[#F4F0E9]'
          )}
        >
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            {[
              { id: 'all', label: `ALL (${SYSTEM_RULE_PRESETS.length + customRules.length})`, icon: Sparkles },
              { id: 'cinematic', label: 'CINEMATIC & FILM (6)', icon: Film },
              { id: 'realism', label: 'PHOTOREALISM (4)', icon: Camera },
              { id: 'creative', label: 'CREATIVE & 3D (6)', icon: Palette },
              { id: 'custom', label: `MY CUSTOM (${customRules.length})`, icon: Bookmark },
            ].map((tab) => {
              const Icon = tab.icon
              const isTabSelected = selectedCategory === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedCategory(tab.id as RuleCategory)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer whitespace-nowrap',
                    isTabSelected
                      ? 'bg-amber-500 text-stone-950 shadow-xs'
                      : theme === 'dark'
                      ? 'text-stone-300 hover:text-white hover:bg-white/5'
                      : 'text-stone-700 hover:text-black hover:bg-black/5'
                  )}
                >
                  <Icon className="size-3" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartCreateCustom}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 text-amber-500 font-bold text-[11px] transition-all cursor-pointer shadow-xs active:scale-95"
            >
              <Plus className="size-3.5" />
              <span>CREATE CUSTOM RULE</span>
            </button>
          </div>
        </div>

        {/* Modal Body: Rules Grid + Custom Form */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Custom Rule Creation/Editing Drawer */}
          {isCreatingCustom && (
            <div
              className={cn(
                'p-4 rounded-xl border-2 transition-all space-y-3 animate-in fade-in slide-in-from-top-2 duration-150',
                theme === 'dark' ? 'border-amber-500/50 bg-[#16161C]' : 'border-amber-500/50 bg-amber-50/50'
              )}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bookmark className="size-4 text-amber-500" />
                  <span className="font-bold text-xs uppercase tracking-wide text-amber-500">
                    {editingCustomId ? 'EDIT CUSTOM RULE' : 'CREATE NEW CUSTOM RULE'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreatingCustom(false)}
                  className="p-1 rounded text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-mono font-bold text-stone-400">RULE NAME</label>
                  <input
                    type="text"
                    value={customFormName}
                    onChange={(e) => setCustomFormName(e.target.value)}
                    placeholder="e.g. My Brand Aesthetic, Cyber Samurai..."
                    className={cn(
                      'w-full px-3 py-2 rounded-lg border text-xs outline-none font-sans',
                      theme === 'dark' ? 'bg-black/60 border-white/10 text-white' : 'bg-white border-black/10 text-black'
                    )}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-mono font-bold text-stone-400">BADGE (TAG)</label>
                  <input
                    type="text"
                    value={customFormBadge}
                    maxLength={8}
                    onChange={(e) => setCustomFormBadge(e.target.value.toUpperCase())}
                    placeholder="e.g. BRAND"
                    className={cn(
                      'w-full px-3 py-2 rounded-lg border text-xs font-mono font-bold outline-none uppercase',
                      theme === 'dark' ? 'bg-black/60 border-white/10 text-amber-400' : 'bg-white border-black/10 text-amber-600'
                    )}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-mono font-bold text-stone-400">
                  SYSTEM DIRECTIVE (PREPENDED ON TOP OF PROMPTS)
                </label>
                <textarea
                  value={customFormPrompt}
                  onChange={(e) => setCustomFormPrompt(e.target.value)}
                  rows={3}
                  placeholder="Enter the master prompt instructions to prepend to every video and image generation..."
                  className={cn(
                    'w-full p-3 rounded-lg border text-xs font-mono resize-y leading-relaxed outline-none focus:ring-1 focus:ring-amber-500',
                    theme === 'dark' ? 'bg-black/80 border-white/10 text-stone-200' : 'bg-white border-black/10 text-stone-900'
                  )}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsCreatingCustom(false)}
                  className="px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  disabled={!customFormName.trim() || !customFormPrompt.trim()}
                  className="px-4 py-1.5 rounded-lg bg-amber-500 text-stone-950 font-bold text-xs hover:bg-amber-400 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  Save & Apply Rule
                </button>
              </div>
            </div>
          )}

          {/* Direct Prompt (None) Option */}
          {(selectedCategory === 'all' || selectedCategory === 'custom') && (
            <div
              onClick={() => {
                onSelectRule('none', '')
                onToggleEnabled(false)
              }}
              className={cn(
                'group p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between',
                activeRuleId === 'none' || !isEnabled
                  ? 'border-amber-500 bg-amber-500/10 shadow-sm'
                  : theme === 'dark'
                  ? 'border-white/10 bg-[#141418] hover:border-white/20 hover:bg-[#181820]'
                  : 'border-black/10 bg-stone-50 hover:border-black/20 hover:bg-stone-100'
              )}
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    'size-8 rounded-lg flex items-center justify-center font-mono font-bold text-xs',
                    activeRuleId === 'none' || !isEnabled
                      ? 'bg-amber-500 text-stone-950 font-black'
                      : 'bg-stone-500/20 text-stone-400'
                  )}
                >
                  OFF
                </div>
                <div>
                  <div className="font-bold text-xs">Direct Prompt (No Rule Applied)</div>
                  <div className="text-[11px] opacity-70">
                    Submit prompts directly without any prepended master system directives.
                  </div>
                </div>
              </div>
              {(activeRuleId === 'none' || !isEnabled) && (
                <div className="flex items-center gap-1.5 text-amber-500 font-bold font-mono text-xs">
                  <Check className="size-4" />
                  <span>DIRECT</span>
                </div>
              )}
            </div>
          )}

          {/* User Saved Custom Rules List */}
          {(selectedCategory === 'all' || selectedCategory === 'custom') && customRules.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-mono font-bold text-amber-500 uppercase flex items-center justify-between">
                <span>MY SAVED CUSTOM RULES ({customRules.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {customRules.map((c) => {
                  const isSelected = activeRuleId === c.id && isEnabled
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        onSelectRule(c.id, c.prompt)
                        if (!isEnabled) onToggleEnabled(true)
                      }}
                      className={cn(
                        'group relative p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between shadow-xs',
                        isSelected
                          ? 'border-amber-500 bg-amber-500/15 shadow-md shadow-amber-500/10'
                          : theme === 'dark'
                          ? 'border-white/10 bg-[#141418] hover:border-white/25 hover:bg-[#181820]'
                          : 'border-black/10 bg-white hover:border-black/25 hover:bg-[#FAF8F5]'
                      )}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs font-display">{c.name}</span>
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/40 text-amber-500 border border-amber-500/20">
                              {c.badge}
                            </span>
                          </div>
                          {isSelected && <Check className="size-4 text-amber-500 shrink-0" />}
                        </div>
                        <p className="text-[11px] opacity-75 font-mono line-clamp-2 mt-1.5 leading-relaxed">
                          {c.prompt}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-3 pt-2 border-t border-white/5 text-[10px] font-mono">
                        <span className="opacity-50">Custom Directive</span>
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleStartEditCustom(c)}
                            className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white transition-colors cursor-pointer"
                            title="Edit rule"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomRule(c.id)}
                            className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-400 transition-colors cursor-pointer"
                            title="Delete rule"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Built-in Preset Rules Grid */}
          {selectedCategory !== 'custom' && (
            <div className="space-y-2">
              <div className="text-[11px] font-mono font-bold text-stone-400 uppercase">
                <span>CURATED PRODUCTION PRESETS ({filteredPresets.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredPresets.map((p) => {
                  const isSelected = activeRuleId === p.id && isEnabled
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        onSelectRule(p.id, p.prompt)
                        if (!isEnabled) onToggleEnabled(true)
                      }}
                      className={cn(
                        'group p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between shadow-xs',
                        isSelected
                          ? 'border-amber-500 bg-amber-500/15 shadow-md shadow-amber-500/10'
                          : theme === 'dark'
                          ? 'border-white/10 bg-[#141418] hover:border-white/25 hover:bg-[#181820]'
                          : 'border-black/10 bg-white hover:border-black/25 hover:bg-[#FAF8F5]'
                      )}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs font-display">{p.name}</span>
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/40 text-amber-500 border border-amber-500/20">
                              {p.badge}
                            </span>
                          </div>
                          {isSelected && <Check className="size-4 text-amber-500 shrink-0" />}
                        </div>
                        <p className="text-[11px] opacity-75 font-sans line-clamp-2 mt-1 leading-relaxed">
                          {p.description}
                        </p>
                      </div>

                      <div className="mt-3 pt-2 border-t border-white/5 flex items-center justify-between text-[10px] font-mono opacity-60">
                        <span>Category: {p.category.toUpperCase()}</span>
                        <span>Click to apply</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Active Prompt Directive Inspector & Fine-Tuner */}
          {isEnabled && activeRuleId !== 'none' && (
            <div
              className={cn(
                'p-4 rounded-xl border space-y-2 mt-4',
                theme === 'dark' ? 'border-white/10 bg-[#141418]' : 'border-black/10 bg-[#FAF8F5]'
              )}
            >
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-bold font-mono text-amber-500">
                  <Sliders className="size-3.5" />
                  <span>ACTIVE DIRECTIVE PROMPT (LIVE INJECTED)</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-stone-400">
                  <span>{activePromptText.length} characters</span>
                  <button
                    type="button"
                    onClick={() => {
                      const found = SYSTEM_RULE_PRESETS.find((p) => p.id === activeRuleId)
                      if (found) onUpdateActivePromptText(found.prompt)
                    }}
                    className="hover:text-amber-500 flex items-center gap-1 cursor-pointer"
                    title="Reset to original preset prompt"
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
              <textarea
                value={activePromptText}
                onChange={(e) => onUpdateActivePromptText(e.target.value)}
                rows={3}
                className={cn(
                  'w-full p-3 rounded-lg border text-xs font-mono resize-y leading-relaxed outline-none focus:ring-1 focus:ring-amber-500',
                  theme === 'dark' ? 'bg-black/80 border-amber-500/30 text-stone-200' : 'bg-white border-amber-500/30 text-stone-900'
                )}
                placeholder="Fine-tune the active system prompt..."
              />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className={cn(
            'flex items-center justify-between px-5 py-3 border-t font-mono text-xs shrink-0',
            theme === 'dark' ? 'border-white/10 bg-[#141418]' : 'border-black/10 bg-[#FAF8F5]'
          )}
        >
          <div className="flex items-center gap-2">
            <span className="opacity-60 text-[11px]">STATUS:</span>
            <span
              className={cn(
                'px-2 py-0.5 rounded font-bold text-[10px]',
                isEnabled && activeRuleId !== 'none'
                  ? 'bg-amber-500 text-stone-950 font-black'
                  : 'bg-stone-500/20 text-stone-400'
              )}
            >
              {isEnabled && activeRuleId !== 'none' ? 'RULE ACTIVE ON TOP' : 'DIRECT PROMPTS ONLY'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs transition-all shadow-xs cursor-pointer active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
