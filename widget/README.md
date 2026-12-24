# Mi Día: widget para iPhone

Muestra los eventos de hoy del calendario del iPhone y el clima del lugar donde estás.

## Instalación

1. Instalar **Scriptable** (gratis) desde el App Store y abrirla una vez.
2. Tocar **+**, pegar todo el contenido de `MiDia.js` y ponerle de nombre `Mi Día`.
3. Tocar ▶ y aceptar los permisos de calendario y ubicación. Aparece una vista previa.
4. En la pantalla de inicio: mantener apretado un lugar vacío → Editar → Agregar widget →
   Scriptable → elegir tamaño.
5. Mantener apretado el widget → Editar widget → en *Script*, elegir `Mi Día`.

Si el clima no aparece en el widget: Ajustes → Privacidad y seguridad → Localización →
Scriptable, y permitir también el uso en widgets.

## Notas

- Google Calendar aparece si la cuenta está en Ajustes → Apps → Calendario → Cuentas.
- Los calendarios a mostrar y otras opciones están en `AJUSTES`, al principio del script.
- El clima viene de [Open-Meteo](https://open-meteo.com), sin cuenta ni clave. Se le manda
  la ubicación redondeada (cerca de 1 km). Los eventos no salen del teléfono.
- iOS decide cuándo se actualiza el widget; el script pide cada 30 minutos.
