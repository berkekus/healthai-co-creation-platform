import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import ConfirmDialog from '../ui/ConfirmDialog'
import { fetchPartnerCandidates } from '../../lib/feedbackApi'
import type { PartnerChoice } from '../../types/feedback.types'

interface Props {
  postId: string
  postTitle: string
  /** Pre-selects the person, e.g. when closing the post from a meeting with them. */
  preselectedId?: string
  busy: boolean
  error: string | null
  onConfirm: (choice: PartnerChoice) => void
  onCancel: () => void
}

const OTHER = '__other__'
const PARTNER_NAME_MAX = 100

/**
 * Confirms Partner Found and asks who the partner is: one of the people the author met
 * through the post, or someone else. The choice decides who gets the feedback check-in.
 */
export default function PartnerFoundDialog({ postId, postTitle, preselectedId, busy, error, onConfirm, onCancel }: Props) {
  const { t } = useTranslation()
  const groupId = useId()
  const candidates = useQuery({
    queryKey: ['posts', 'partner-candidates', postId],
    queryFn: ({ signal }) => fetchPartnerCandidates(postId, signal),
    staleTime: 0,
  })
  const list = candidates.data ?? []
  const [picked, setPicked] = useState<string | null>(preselectedId ?? null)
  const [otherName, setOtherName] = useState('')
  // A pre-selected person who is not among the candidates (no confirmed meeting) cannot be chosen.
  const selected = picked === OTHER || list.some(c => c.id === picked) ? picked : null

  const confirm = () => {
    if (!selected) return
    onConfirm(selected === OTHER
      ? { external: true, ...(otherName.trim() ? { partnerName: otherName.trim() } : {}) }
      : { partnerId: selected })
  }

  const optionCls = (active: boolean) =>
    `flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition ${active ? 'border-hai-plum bg-surface-subtle' : 'border-line-strong hover:border-hai-teal'}`

  return (
    <ConfirmDialog
      title={t('partnerFound.confirmTitle')}
      confirmLabel={busy ? t('common.loading') : t('partnerFound.confirm')}
      cancelLabel={t('common.cancel')}
      onConfirm={confirm}
      onCancel={onCancel}
      busy={busy}
      confirmDisabled={!selected}
      error={error}
    >
      <p>{t('partnerFound.confirmBody', { title: postTitle })}</p>

      <fieldset className="pt-1">
        <legend className="text-sm font-black text-hai-plum">{t('partnerFound.choose')}</legend>
        <p className="mt-1 text-xs font-semibold text-ink-muted">{t('partnerFound.chooseHint')}</p>
        <div className="mt-3 max-h-[240px] space-y-2 overflow-y-auto">
          {candidates.isPending ? (
            <p className="text-xs font-semibold text-ink-muted">{t('common.loading')}</p>
          ) : list.length === 0 ? (
            <p className="text-xs font-semibold text-ink-muted">{t('partnerFound.noCandidates')}</p>
          ) : (
            list.map(candidate => (
              <label key={candidate.id} className={optionCls(selected === candidate.id)}>
                <input
                  type="radio"
                  name={`${groupId}-partner`}
                  checked={selected === candidate.id}
                  onChange={() => setPicked(candidate.id)}
                  className="mt-1 accent-hai-plum"
                />
                <span className="text-sm font-black text-hai-plum">{candidate.name}</span>
              </label>
            ))
          )}
          <label className={optionCls(selected === OTHER)}>
            <input
              type="radio"
              name={`${groupId}-partner`}
              checked={selected === OTHER}
              onChange={() => setPicked(OTHER)}
              className="mt-1 accent-hai-plum"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black text-hai-plum">{t('partnerFound.other')}</span>
              <span className="block text-xs font-semibold text-ink-muted">{t('partnerFound.otherHint')}</span>
              {selected === OTHER && (
                <input
                  type="text"
                  value={otherName}
                  maxLength={PARTNER_NAME_MAX}
                  onChange={event => setOtherName(event.target.value)}
                  placeholder={t('partnerFound.otherName')}
                  aria-label={t('partnerFound.otherName')}
                  className="mt-2 h-10 w-full rounded-xl border border-line-strong px-3 text-sm font-semibold text-hai-plum outline-none focus:border-hai-plum"
                />
              )}
            </span>
          </label>
        </div>
      </fieldset>

      <p>{t('partnerFound.confirmUndo')}</p>
    </ConfirmDialog>
  )
}
