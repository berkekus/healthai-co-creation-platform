import LegalDocument, { type LegalSection } from '../../components/legal/LegalDocument'

/** The terms of use. */
const SECTIONS: LegalSection[] = [
  { key: 'platform', icon: 'hub' },
  { key: 'joining', icon: 'how_to_reg' },
  { key: 'account', icon: 'account_circle' },
  { key: 'posting', icon: 'edit_note' },
  { key: 'meetings', icon: 'handshake' },
  { key: 'notDo', icon: 'block' },
  { key: 'responsibility', icon: 'balance' },
  { key: 'suspension', icon: 'pause_circle' },
  { key: 'changes', icon: 'update' },
  { key: 'law', icon: 'gavel' },
]

export default function TermsPage() {
  return <LegalDocument ns="termsPage" badgeIcon="description" sections={SECTIONS} />
}
