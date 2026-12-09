# Deudas CO · Seguimiento Diario

Aplicación web progresiva (**PWA**) ligera y sin dependencias para llevar el control diario de deudas y abonos desde el celular.

## Características
- **Calendario colombiano completo**: excluye sábados, domingos y los 18 festivos oficiales de Colombia (Ley Emiliani y Semana Santa), con interruptor para habilitarlos si deseas contar todos los días del mes.
- **Recálculo automático diario**: calcula cuánto abonar cada día según lo que falta del mes y permite marcar cuotas mensuales pagadas descontando inmediatamente del saldo de la deuda.
- **Cuotas variables por mes**: soporta cuotas distintas según el mes (por ejemplo diciembre, enero, febrero).
- **Plan recomendado**: simula estrategias **Bola de nieve** o **Avalancha** para liquidar deudas más rápido y ahorrar intereses.
- **Guardado local persistente**: almacenamiento doble en **IndexedDB + localStorage**, bitácora de procesos y exportación/importación en JSON y CSV.
- **Instalable en el teléfono (PWA)**: lista para instalarse desde Chrome (Android) o Safari (iOS) mediante GitHub Pages / HTTPS.
