'use client'

import { useState, useCallback } from 'react'
import { useI18n } from '@/lib/i18n'
import { computeBookingTotals } from './lib/booking-totals'
import LegalModal from '@/app/components/legal/legal-modal'
import { CONFIG_DEFAULTS } from './lib/config-defaults'
import type { DestinationData } from './lib/types'

interface StepPaymentProps {
  bookingReference: string
  packageId: string
  customerEmail: string
  customerName: string
  customerPhone: string
  customerCountry?: string
  customerNotes?: string
  flightData: FlightData
  destinationAddress: string
  needReturn?: boolean
  travelerProfile?: string
  onPaymentSuccess: () => void
  onPaymentError: (message: string) => void
  config?: BookingConfig | null
  destination?: DestinationData | null
}

interface BookingConfig {
  packages: Record<string, {
    name: string
    base_price_usd?: number
    price?: number
    service_fee_flat?: number
    price_per_person_usd?: number
    features?: string[]
    tours?: Array<{ id: number; name: string; description: string; price_per_person_usd: number; vehicle_type?: string; duration_hours?: number }>
    is_popular?: boolean
  }>
  returnTripCharge: number
  serviceFee: number
  taxRate: number
  currency: string
  advanceBookingDays: number
  trips?: Array<{ id: string; name: string; price_per_person_usd: number }>
  trm?: number
  experiences?: Record<string, number>
}

interface FlightData {
  flightNumber: string
  airline: string
  arrivalDate: string
  arrivalTime: string
  needReturn?: boolean
  returnDate?: string
  returnTime?: string
}

export default function StepPayment({
  bookingReference,
  packageId,
  customerEmail,
  customerName,
  customerPhone,
  customerCountry,
  customerNotes,
  flightData,
  destinationAddress,
  needReturn,
  travelerProfile,
  onPaymentSuccess,
  onPaymentError,
  config,
  destination,
}: StepPaymentProps) {
  const { t } = useI18n()
  const paymentT = t.booking.steps.payment
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<'ready' | 'redirecting'>('ready')
  const [consents, setConsents] = useState({ terms: false, privacy: false, refund: false, termsAndConditions: false })
  const [modalPage, setModalPage] = useState<'terms' | 'privacy' | 'refund' | null>(null)
  const allConsentsAccepted = consents.terms && consents.privacy && consents.refund && consents.termsAndConditions

  const handlePay = useCallback(async () => {
    setPhase('redirecting')
    setError(null)

    try {
      // ── 1. Crear la orden en la BD antes de iniciar el pago ──
      // Esto hace que la reserva quede registrada (fuente de verdad) y que el
      // webhook de Polar, al confirmar el pago, la encuentre y la pase a
      // 'confirmed' / 'paid' para que admin y conductor la vean.
      const hotelId = destination?.selectedHotelId ?? null
      const roomId = destination?.selectedRoomId ?? null
      const needReturnFlag = needReturn ?? flightData.needReturn ?? false
      const numPeople = Math.max(1, Math.floor(destination?.numPeople || 1))

      const orderRes = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: bookingReference,
          package: packageId,
          customer: {
            name: customerName,
            email: customerEmail,
            phone: customerPhone,
            country: customerCountry || '',
            language: 'es',
            language_code: 'es',
            notes: customerNotes || '',
          },
          flight: {
            flightNumber: flightData.flightNumber,
            airline: flightData.airline,
            arrivalDate: flightData.arrivalDate,
            arrivalTime: flightData.arrivalTime,
            returnDate: flightData.returnDate || '',
            returnTime: flightData.returnTime || '',
            needReturn: needReturnFlag,
          },
          destination: {
            address: destinationAddress,
            hasPlace: destination?.hasPlace ?? true,
            additionalTrips: destination?.additionalTrips ?? [],
            numPeople,
            selectedHotelId: hotelId,
            selectedRoomId: roomId,
          },
          profile: travelerProfile || '',
          consents: {
            terms: consents.terms,
            privacy: consents.privacy,
            refund: consents.refund,
            acceptedAt: new Date().toISOString(),
            termsVersion: '1.0',
            privacyVersion: '1.0',
            refundVersion: '1.0',
          },
        }),
      })

      if (!orderRes.ok) {
        const data = await orderRes.json().catch(() => ({}))
        setError(data.message || 'No se pudo crear la reserva. Inténtalo de nuevo.')
        setPhase('ready')
        return
      }
      await orderRes.json()

      let numNights = 0
      if (hotelId) {
        if (flightData.arrivalDate && flightData.returnDate) {
          const arr = new Date(flightData.arrivalDate)
          const ret = new Date(flightData.returnDate)
          const diffMs = ret.getTime() - arr.getTime()
          numNights = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
        } else {
          numNights = 1
        }
      }

      const res = await fetch('/api/checkout/polar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingReference,
          packageId,
          customerEmail,
          customerName,
          customerPhone,
          customerCountry: customerCountry || '',
          customerNotes: customerNotes || '',
          needReturn: needReturn ?? flightData.needReturn ?? false,
          tour_ids: destination?.additionalTrips ?? [],
          num_people: Math.max(1, Math.floor(destination?.numPeople || 1)),
          flightNumber: flightData.flightNumber,
          airline: flightData.airline,
          arrivalDate: flightData.arrivalDate,
          arrivalTime: flightData.arrivalTime,
          destinationAddress,
          returnDate: flightData.returnDate || '',
          returnTime: flightData.returnTime || '',
          hotelId,
          roomId,
          numNights,
          travelerProfile: travelerProfile || '',
          destinationHasPlace: destination?.hasPlace ?? true,
          consents: {
            terms: consents.terms,
            privacy: consents.privacy,
            refund: consents.refund,
            acceptedAt: new Date().toISOString(),
            termsVersion: '1.0',
          },
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        if (res.status === 409) {
          setError(t.booking.steps.payment.alreadyInProgress)
        } else {
          setError(data.message || t.booking.steps.payment.couldNotInitiate)
        }
        setPhase('ready')
        return
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      } else {
        setError('No checkout URL received')
        setPhase('ready')
      }
    } catch {
      setError(t.booking.steps.payment.serviceUnreachable)
      setPhase('ready')
    }
  }, [bookingReference, packageId, customerEmail, customerName, customerPhone, customerCountry, customerNotes, needReturn, flightData, destination, destinationAddress, travelerProfile, consents, t])

  const hasReturn = needReturn ?? flightData.needReturn ?? false
  const packageName = t.booking.steps.packages.packages[packageId as keyof typeof t.booking.steps.packages.packages]?.name || packageId
  const basePrice = config?.packages?.[packageId]?.base_price_usd ?? config?.packages?.[packageId]?.price ?? 0
  const serviceFeeFlat = config?.packages?.[packageId]?.service_fee_flat ?? 0
  const returnCharge = hasReturn ? (config?.returnTripCharge ?? CONFIG_DEFAULTS.returnTripCharge) : 0
  const serviceFee = config?.serviceFee ?? CONFIG_DEFAULTS.serviceFee
  const taxRate = config?.taxRate ?? CONFIG_DEFAULTS.taxRate
  const packageTours = config?.packages?.[packageId]?.tours ?? []
  const selectedTrips = destination?.additionalTrips ?? []
  const numPeople = Math.max(1, Math.floor(destination?.numPeople || 1))

  // Build tours array from selected trips using admin-configured prices
  const tours = selectedTrips.map((tripId: string) => {
    const tour = packageTours.find((t: any) => String(t.id) === tripId || t.name === tripId)
    return {
      price: tour?.price_per_person_usd ?? 0,
      numPeople,
    }
  })

  const totals = computeBookingTotals({ basePrice, serviceFeeFlat, returnCharge, tours, serviceFee, taxRate })
  const totalPrice = totals.total
  const tripLabels = t.booking.steps.destination.trips
  const packageT = t.booking.steps.packages.packages[packageId as keyof typeof t.booking.steps.packages.packages]

  return (
    <div>
      <h2 className="text-display-lg text-white mb-2 font-display">{paymentT.title}</h2>
      <p className="text-body-md text-[var(--text-secondary)] mb-6">
        {paymentT.subtitle}
      </p>

      <div className="bg-[var(--bg-elevated)] rounded-[var(--radius-lg)] p-5 mb-8 border border-[var(--border)]">
        <h4 className="text-[14px] font-semibold text-white mb-4 pb-3 border-b border-[var(--border)] flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          {paymentT.summaryTitle}
        </h4>

        <div className="space-y-0">
          {packageT?.name && (
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-[var(--text-secondary)]">{paymentT.summaryExperience}</span>
              <span className="text-white font-medium">{packageT.name}</span>
            </div>
          )}
          {totals.serviceFeeFlat > 0 && (
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-[var(--text-secondary)]">{paymentT.summaryService || 'Service'}</span>
              <span className="text-white font-medium">+${totals.serviceFeeFlat.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between py-2.5 text-[13px]">
            <span className="text-[var(--text-secondary)]">{paymentT.summaryArrival || 'Arrival'}</span>
            <span className="text-white font-medium">{flightData.arrivalDate || '-'}</span>
          </div>
          <div className="flex justify-between py-2.5 text-[13px]">
            <span className="text-[var(--text-secondary)]">{paymentT.summaryFlight || 'Flight'}</span>
            <span className="text-white font-medium">{flightData.flightNumber || '-'}</span>
          </div>
          <div className="flex justify-between py-2.5 text-[13px]">
            <span className="text-[var(--text-secondary)]">{paymentT.summaryDestination || 'Destination'}</span>
            <span className="text-white font-medium max-w-[200px] truncate text-right">{destinationAddress || paymentT.summaryToBeConfirmed || 'To be confirmed'}</span>
          </div>
          {hasReturn && (
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-[var(--text-secondary)]">{paymentT.summaryReturnTrip || 'Return Transport'}</span>
              <span className="text-[var(--accent-gold)] font-medium">+${config?.returnTripCharge ?? CONFIG_DEFAULTS.returnTripCharge}.00</span>
            </div>
          )}
          {selectedTrips.length > 0 && (
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-[var(--text-secondary)]">{paymentT.summaryExperiences || 'Tours'}</span>
              <span className="text-white font-medium">{selectedTrips.length} {selectedTrips.length === 1 ? 'tour' : 'tours'}</span>
            </div>
          )}
          {tours.map((tour, idx) => {
            const tripId = selectedTrips[idx]
            const tourConfig = packageTours.find((t: any) => String(t.id) === tripId || t.name === tripId)
            const label = tourConfig?.name || tripId
            return (
              <div key={idx} className="flex justify-between py-1.5 text-[12px]">
                <span className="text-[var(--text-secondary)]">
                  {label} <span className="text-[var(--text-muted)]">(${tour.price.toFixed(2)} × {tour.numPeople})</span>
                </span>
                <span className="text-white font-medium">${(tour.price * tour.numPeople).toFixed(2)}</span>
              </div>
            )
          })}
          {totals.toursTotal > 0 && (
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-[var(--text-secondary)]">{paymentT.summaryExperiences} total</span>
              <span className="text-[var(--accent-gold)] font-medium">+${totals.toursTotal.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between py-3 mt-2 border-t border-[var(--border)] text-[15px] font-semibold">
            <span className="text-white">{paymentT.summaryTotal}</span>
            <span className="text-[var(--accent-gold)]">${Number(totalPrice).toFixed(2)} USD</span>
          </div>

          {config?.trm && (
            <div className="mt-2 text-[11px] text-[var(--text-muted)] text-right">
              TRM: {Number(config.trm).toLocaleString('es-CO')} COP/USD · Total: ${(totalPrice * Number(config.trm)).toLocaleString('es-CO')} COP
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-[var(--radius-md)] bg-[rgba(248,113,113,0.1)] border border-[rgba(248,113,113,0.2)] flex items-start gap-3" role="alert">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--ui-danger)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <div>
            <p className="text-body-md text-[var(--ui-danger)] font-medium">{error}</p>
            <button
              type="button"
              onClick={() => { setError(null); setPhase('ready') }}
              className="text-body-md text-[var(--accent-gold)] underline mt-1 hover:text-[var(--accent-gold-light)]"
            >
              {paymentT.tryAgain}
            </button>
          </div>
        </div>
      )}

      {/* Legal Modals */}
      <LegalModal isOpen={modalPage === 'terms'} onClose={() => setModalPage(null)} pageKey="terms" />
      <LegalModal isOpen={modalPage === 'privacy'} onClose={() => setModalPage(null)} pageKey="privacy" />
      <LegalModal isOpen={modalPage === 'refund'} onClose={() => setModalPage(null)} pageKey="refund" />

      <div className="mb-6 space-y-3">
        <p className="text-[13px] text-[var(--text-muted)] mb-2">{paymentT.acceptTermsLabel || 'Please accept each policy to continue:'}</p>
        
        {/* Terms of Service */}
        <label className="flex items-start gap-3 cursor-pointer group">
          <input
            type="checkbox"
            checked={consents.terms}
            onChange={(e) => setConsents(prev => ({ ...prev, terms: e.target.checked }))}
            className="mt-1 h-4 w-4 rounded border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent-gold)] focus:ring-[var(--accent-gold)] focus:ring-offset-0"
          />
          <span className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {paymentT.acceptTerms}{' '}
            <button type="button" onClick={() => setModalPage('terms')} className="text-[var(--accent-gold)] underline hover:text-[var(--accent-gold-light)]">{paymentT.termsLink}</button>
          </span>
        </label>

        {/* Privacy Policy */}
        <label className="flex items-start gap-3 cursor-pointer group">
          <input
            type="checkbox"
            checked={consents.privacy}
            onChange={(e) => setConsents(prev => ({ ...prev, privacy: e.target.checked }))}
            className="mt-1 h-4 w-4 rounded border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent-gold)] focus:ring-[var(--accent-gold)] focus:ring-offset-0"
          />
          <span className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {paymentT.acceptPrivacy || 'I accept the'}{' '}
            <button type="button" onClick={() => setModalPage('privacy')} className="text-[var(--accent-gold)] underline hover:text-[var(--accent-gold-light)]">{paymentT.privacyLink}</button>
          </span>
        </label>

        {/* Refund Policy */}
        <label className="flex items-start gap-3 cursor-pointer group">
          <input
            type="checkbox"
            checked={consents.refund}
            onChange={(e) => setConsents(prev => ({ ...prev, refund: e.target.checked }))}
            className="mt-1 h-4 w-4 rounded border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent-gold)] focus:ring-[var(--accent-gold)] focus:ring-offset-0"
          />
          <span className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {paymentT.acceptRefund || 'I accept the'}{' '}
            <button type="button" onClick={() => setModalPage('refund')} className="text-[var(--accent-gold)] underline hover:text-[var(--accent-gold-light)]">{paymentT.refundLink}</button>
          </span>
        </label>

        <div className="my-4">
          <div className="flex items-start gap-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={consents.termsAndConditions}
              onChange={(e) => setConsents(prev => ({ ...prev, termsAndConditions: e.target.checked }))}
              className="mt-1 h-4 w-4 rounded border-[var(--border)] bg-[var(--bg-card)] text-[var(--accent-gold)] focus:ring-[var(--accent-gold)] focus:ring-offset-0"
            />
            <span className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {t.booking.steps.payment.acceptTermsAndConditions || 'I accept the Terms and Conditions'}{' '}
              <button type="button" onClick={() => setModalPage('terms')} className="text-[var(--accent-gold)] underline hover:text-[var(--accent-gold-light)]">{paymentT.termsLink}</button>
            </span>
          </div>
        </div>

        {!consents.termsAndConditions && (
          <p className="text-[12px] text-[var(--ui-danger)] mt-1 ml-7">
            {t.booking.steps.payment.mustAcceptTerms || 'You must accept the Terms and Conditions to continue'}
          </p>
        )}
      </div>

      {phase === 'ready' && (
        <div>
          <button
            onClick={handlePay}
            disabled={!allConsentsAccepted}
            className="w-full py-4 rounded-xl bg-gradient-to-r from-[var(--accent-gold)] to-[var(--accent-gold-light)] text-[var(--bg-dark)] text-label-md font-bold hover:from-[var(--accent-gold-light)] hover:to-[var(--accent-gold)] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_4px_14px_rgba(212,165,116,0.25)] hover:shadow-[0_6px_20px_rgba(212,165,116,0.35)]"
          >
            {t.common.payAndConfirm}
          </button>
        </div>
      )}

      {phase === 'redirecting' && (
        <div className="flex items-center gap-3 mt-4 text-[var(--text-secondary)]" aria-live="polite">
          <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-body-md">{paymentT.preparingForm}</span>
        </div>
      )}
    </div>
  )
}
