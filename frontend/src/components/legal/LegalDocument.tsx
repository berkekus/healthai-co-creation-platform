import { Trans, useTranslation } from 'react-i18next'
import PageWrapper from '../layout/PageWrapper'
import { CONTACT_EMAIL } from '../../constants/site'

type Tone = 'mint' | 'lime' | 'cream'

const TONES: Record<Tone, { disc: string; icon: string }> = {
  mint:  { disc: 'bg-hai-mint text-hai-plum',  icon: 'bg-hai-mint/60' },
  lime:  { disc: 'bg-hai-lime text-hai-plum',  icon: 'bg-hai-lime/70' },
  cream: { disc: 'bg-hai-cream text-hai-plum', icon: 'bg-hai-cream/70' },
}
const TONE_ORDER: Tone[] = ['mint', 'lime', 'cream']

/** One numbered section of a legal text, as the translation files hold it. */
interface Section {
  title: string
  paragraphs?: string[]
  items?: string[]
  /** A table: the header labels, then one row per key with the same columns. */
  table?: Record<string, string>
  rows?: Record<string, Record<string, string>>
  /** Paragraphs after the list or the table. */
  after?: string[]
}

export interface LegalSection {
  key: string
  icon: string
}

/** Inline markup the texts may use: <mail> becomes a link to the contact address. */
const MARKUP = {
  mail: <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-hai-plum underline underline-offset-2 hover:text-hai-teal" />,
}

/**
 * A legal text (privacy policy, terms of use) laid out as numbered cards. The text lives in the
 * translation files under `<ns>.sections`; the English text is binding, so other languages
 * show a note saying so.
 */
export default function LegalDocument({ ns, badgeIcon, sections }: { ns: string; badgeIcon: string; sections: LegalSection[] }) {
  const { t, i18n } = useTranslation()
  const text = (key: string) => t(`${ns}.${key}`)
  const rich = (key: string) => (
    <Trans i18nKey={`${ns}.${key}`} values={{ email: CONTACT_EMAIL }} components={MARKUP} />
  )
  const chip = i18n.exists(`${ns}.gdprBadge`) ? text('gdprBadge') : null
  const intro = i18n.exists(`${ns}.intro`) ? text('intro') : null

  return (
    <PageWrapper maxWidth={820}>
      <div className="relative mb-6 overflow-hidden rounded-[2rem] border border-neutral-100 bg-white p-6 shadow-[0_30px_80px_-30px_rgba(54,33,62,0.12)] md:p-10">
        <div className="pointer-events-none absolute right-0 top-0 h-72 w-72 opacity-60" style={{ background: 'radial-gradient(circle, #B8F3FF 0%, transparent 70%)' }} />
        <div className="relative">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-hai-teal/30 bg-hai-offwhite px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-[0.16em] text-hai-plum">
            <span className="material-symbols-outlined text-sm" aria-hidden="true" style={{ fontVariationSettings: '"FILL" 1' }}>{badgeIcon}</span>
            <span>{text('badge')}</span>
          </div>

          <h1 className="mb-4 font-headline text-4xl font-bold leading-tight tracking-normal text-hai-plum md:text-6xl">
            {text('titleLine1')}<br />{text('titleLine2')}<span className="text-hai-teal">.</span>
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            {chip && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-hai-mint px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.12em] text-hai-plum">
                <span className="h-1.5 w-1.5 rounded-full bg-hai-teal" />
                {chip}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-hai-offwhite px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.12em] text-hai-plum">
              <span className="material-symbols-outlined text-sm" aria-hidden="true" style={{ fontVariationSettings: '"FILL" 1' }}>event</span>
              {text('lastUpdated')}
            </span>
          </div>

          {/* The text was written in English; translations are a courtesy, not the legal text. */}
          {!i18n.resolvedLanguage?.startsWith('en') && text('bindingNote') && (
            <p role="note" className="mt-5 rounded-2xl border border-hai-plum/10 bg-hai-cream/50 px-4 py-3 text-sm font-semibold text-hai-plum">
              {text('bindingNote')}
            </p>
          )}

          {intro && <p className="mt-5 text-sm font-semibold leading-relaxed text-neutral-600">{intro}</p>}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {sections.map(({ key, icon }, index) => {
          const section = t(`${ns}.sections.${key}`, { returnObjects: true }) as Section
          const tone = TONES[TONE_ORDER[index % TONE_ORDER.length]]
          const base = `sections.${key}`
          return (
            <section key={key} id={key} className="rounded-[1.5rem] border border-neutral-100 bg-white p-6 font-body md:p-7">
              <div className="mb-4 flex items-start gap-3">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tracking-[0.12em] ${tone.disc}`}>
                  {String(index + 1).padStart(2, '0')}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="font-headline text-xl font-bold leading-tight tracking-normal text-hai-plum">{section.title}</h2>
                  <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${tone.icon}`}>
                    <span className="material-symbols-outlined text-base text-hai-plum" aria-hidden="true" style={{ fontVariationSettings: '"FILL" 1' }}>{icon}</span>
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-sm leading-relaxed text-neutral-600">
                {section.paragraphs?.map((_, i) => <p key={`p${i}`}>{rich(`${base}.paragraphs.${i}`)}</p>)}

                {section.items && (
                  <ul className="flex flex-col gap-2.5">
                    {section.items.map((_, i) => (
                      <li key={`i${i}`} className="flex items-start gap-3">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-hai-teal" aria-hidden="true" />
                        <span>{rich(`${base}.items.${i}`)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {section.table && section.rows && (
                  <div className="overflow-x-auto rounded-2xl border border-neutral-100">
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead className="bg-hai-offwhite text-xs font-bold uppercase tracking-[0.08em] text-hai-plum">
                        <tr>
                          {Object.entries(section.table).map(([column, label]) => <th key={column} scope="col" className="px-4 py-3">{label}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {Object.entries(section.rows).map(([rowKey, row]) => (
                          <tr key={rowKey}>
                            {Object.keys(section.table!).map((column, i) => (
                              i === 0
                                ? <th key={column} scope="row" className="px-4 py-3 font-semibold text-hai-plum">{row[column]}</th>
                                : <td key={column} className="px-4 py-3">{row[column]}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {section.after?.map((_, i) => <p key={`a${i}`}>{rich(`${base}.after.${i}`)}</p>)}
              </div>
            </section>
          )
        })}
      </div>
    </PageWrapper>
  )
}
