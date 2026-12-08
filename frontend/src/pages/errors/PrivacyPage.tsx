import LegalDocument, { type LegalSection } from '../../components/legal/LegalDocument'

/** The privacy policy: the information notice under GDPR Art. 13–14 and KVKK Art. 10. */
const SECTIONS: LegalSection[] = [
  { key: 'controller', icon: 'corporate_fare' },
  { key: 'collect', icon: 'database' },
  { key: 'notCollected', icon: 'block' },
  { key: 'purposes', icon: 'gavel' },
  { key: 'sharing', icon: 'visibility' },
  { key: 'storage', icon: 'public' },
  { key: 'retention', icon: 'schedule' },
  { key: 'rights', icon: 'account_circle' },
  { key: 'security', icon: 'lock' },
  { key: 'cookies', icon: 'cookie' },
  { key: 'changes', icon: 'update' },
]

export default function PrivacyPage() {
  return <LegalDocument ns="privacyPage" badgeIcon="shield_lock" sections={SECTIONS} />
}
