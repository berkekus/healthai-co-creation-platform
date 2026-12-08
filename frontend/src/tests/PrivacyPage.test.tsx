import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import PrivacyPage from '../pages/errors/PrivacyPage'
import TermsPage from '../pages/errors/TermsPage'

const renderPrivacy = () => render(<MemoryRouter><PrivacyPage /></MemoryRouter>)
const renderTerms = () => render(<MemoryRouter><TermsPage /></MemoryRouter>)

describe('PrivacyPage', () => {
  afterEach(async () => { await i18n.changeLanguage('en') })

  it('reads in the interface language and says the English text is binding', async () => {
    await i18n.changeLanguage('tr')
    renderPrivacy()

    expect(screen.getByRole('heading', { name: 'Hangi verileri topluyoruz' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Bağlayıcı olan, bu politikanın İngilizce metnidir.')
    // The contact address inside the translated text stays a working link.
    expect(screen.getByRole('link', { name: 'admin@healthcocreate.com' })).toHaveAttribute('href', 'mailto:admin@healthcocreate.com')
  })

  it('is the GDPR and KVKK information notice, with the controller and eleven sections', () => {
    renderPrivacy()

    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    expect(screen.getByText(/information notice under GDPR Articles 13 and 14 and KVKK Article 10/)).toBeInTheDocument()
    expect(screen.getByText(/The data controller \(veri sorumlusu\) is Çankaya University/)).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(11)
  })

  it('lists each purpose with its GDPR and KVKK legal basis', () => {
    renderPrivacy()

    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Purpose', 'GDPR basis', 'KVKK basis'])
    const row = within(table).getByRole('row', { name: /Meeting legal duties/ })
    expect(row).toHaveTextContent('Art. 6(1)(c), legal obligation')
    expect(row).toHaveTextContent('Art. 5(2)(ç), legal obligation')
  })
})

describe('TermsPage', () => {
  afterEach(async () => { await i18n.changeLanguage('en') })

  it('shows the ten terms, with the list of what not to post', () => {
    renderTerms()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terms')
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(10)
    expect(screen.getByText('patient data or any health data about a person')).toBeInTheDocument()
    expect(screen.getByText(/governed by the law of Türkiye/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'admin@healthcocreate.com' })).toHaveAttribute('href', 'mailto:admin@healthcocreate.com')
  })

  it('says the English text is binding on a translation', async () => {
    await i18n.changeLanguage('tr')
    renderTerms()

    expect(screen.getByRole('heading', { name: 'Kimler katılabilir' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Bağlayıcı olan, bu koşulların İngilizce metnidir.')
  })
})
