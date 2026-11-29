import Link from 'next/link'

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-bg-dark font-body antialiased py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <nav className="flex items-center gap-4 mb-6">
          <Link
            href="/booking"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-accent text-[#0a0a0a] font-semibold hover:bg-[var(--accent-gold-light)] transition-colors"
          >
            ← Volver a reservar
          </Link>
        </div>

        <div className="bg-card border border-[var(--border)] rounded-[var(--radius-xl)] p-6 md:p-8 shadow-[var(--shadow-lg)]">
          <h1 className="text-2xl font-display font-bold text-white mb-6">Términos y Condiciones</h1>
          
          <div className="space-y-6">
            <section>
              <h2 className="text-xl font-semibold text-white mb-2">1. Aceptación de Términos</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Al utilizar los servicios de Medellín Premium, usted acepta estos términos y condiciones en su totalidad. Si no está de acuerdo con alguno de estos términos, no debe utilizar nuestros servicios.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">2. Servicios Ofrecidos</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Medellín Premium ofrece servicios de traslado al aeropuerto, paquetes VIP y experiencias turísticas en Medellín, Colombia. Los servicios se detallan en el proceso de reserva y están sujetos a disponibilidad.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">3. Proceso de Reserva</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Todas las reservas deben realizarse a través de nuestro sitio web. Una reserva se considera confirmada una vez que se haya completado el pago a través de nuestra plataforma de pagos (Polar.sh). Recibirá una confirmación por correo electrónico con los detalles de su reserva.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">4. Política de Cancelación y Reembolso</h2>
              <div className="space-y-4">
                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.1 Cancelación Gratuita (más de 24 horas antes)</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    Puede cancelar su reserva sin cargo alguno si lo hace con más de 24 horas de anticipación a la hora programada de llegada. Recibirá un reembolso del 100% del monto pagado a su método de pago original.
                  </p>
                </div>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.2 Cancelación con Reembolso Parcial (entre 1 y 24 horas antes)</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    Si cancela su reserva con menos de 24 horas pero más de 1 hora antes de la hora programada de llegada, se aplicará un cargo del 50% del monto total. Recibirá un reembolso del 50% a su método de pago original.
                  </p>
                </div>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.3 Cancelación sin Reembolso (menos de 1 hora antes)</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    Si cancela su reserva con menos de 1 hora de anticipación a la hora programada de llegada, no habrá reembolso. El 100% del monto pagado se retendrá como cargo por cancelación tardía.
                  </p>
                </div>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.4 Cancelación por parte de Medellín Premium</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    En caso de que Medellín Premium no pueda proporcionar el servicio por razones dentro de su control (por ejemplo, falla del vehículo, enfermedad del conductor), se le ofrecerá una alternativa equivalente o un reembolso del 100% del monto pagado.
                  </p>
                </div>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.5 Proceso de Reembolso</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    Los reembolsos se procesarán a través del mismo método de pago utilizado para la reserva. El tiempo de procesamiento es de 5 a 10 días hábiles, dependiendo de su entidad bancaria. Recibirá una confirmación por correo electrónico una vez procesado el reembolso.
                  </p>
                </div>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--surface)] border border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-white mb-2">4.6 No-Show (No Presentarse)</h3>
                  <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                    Si el cliente no se presenta en el punto de recogida a la hora acordada y no se ha comunicado con nosotros dentro de los 30 minutos posteriores a la hora programada, la reserva se considerará como "no-show" y no será elegible para reembolso.
                  </p>
                </div>
              </div>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">5. Responsabilidades del Cliente</h2>
              <ul className="text-[var(--text-secondary)] text-sm leading-relaxed list-disc pl-6">
                <li>Proporcionar información precisa de llegada de vuelo y datos de contacto.</li>
                <li>Estar listo para la recogida en la hora y lugar acordados.</li>
                <li>Informar cualquier cambio en su llegada con al menos 2 horas de anticipación.</li>
                <li>Pagar el monto total de la reserva antes del servicio.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">6. Responsabilidades de Medellín Premium</h2>
              <ul className="text-[var(--text-secondary)] text-sm leading-relaxed list-disc pl-6">
                <li>Proporcionar transporte seguro y cómodo.</li>
                <li>Conductores capacitados y con licencia.</li>
                <li>Vehículos en buen estado y asegurados.</li>
                <li>Monitorear vuelos y ajustar horarios de recogida según llegadas reales.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">7. Responsabilidad Limitada</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Medellín Premium no será responsable por retrasos causados por factores fuera de nuestro control, incluyendo pero no limitado a: tráfico intenso, condiciones climáticas adversas, cierres de vías, problemas mecánicos imprevistos, o situaciones de fuerza mayor.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">8. Privacidad y Protección de Datos</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                La información personal recopilada durante el proceso de reserva se utiliza únicamente para procesar su reserva y brindarle el servicio. No compartimos su información con terceros excepto cuando sea necesario para prestar el servicio (por ejemplo, con el conductor asignado).
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">9. Ley Aplicable</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Estos términos se rigen por las leyes de la República de Colombia. Cualquier disputa relacionada con estos términos se resolverá en los tribunales de Medellín, Colombia.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white mb-2">10. Cambios a estos Términos</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Medellín Premium se reserva el derecho de modificar estos términos en cualquier momento. Los cambios entrarán en vigencia una vez publicados en esta página. Le recomendamos revisar estos términos periódicamente.
              </p>
            </section>

            <section className="pt-8">
              <h2 className="text-xl font-semibold text-white mb-2">Contacto</h2>
              <p className="text-[var(--text-secondary)] text-sm leading-relaxed">
                Para cualquier consulta sobre estos términos, su reserva o un reembolso, contáctenos:
              </p>
              <ul className="text-[var(--text-secondary)] text-sm leading-relaxed list-disc pl-6">
                <li>Email: admin@localplug.com</li>
                <li>WhatsApp: +57 312 838 6640</li>
                <li>Horario de atención: 24/7</li>
              </ul>
            </section>
          </div>

          <div className="mt-8 pt-8 border-t border-[var(--border)]">
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6">
              <h3 className="text-sm font-semibold text-white mb-2">Términos aceptados el:</h3>
              <p className="text-[var(--text-secondary)] text-sm">{new Date().toLocaleDateString('es-CO')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default TermsPage
