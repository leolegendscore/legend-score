# Legend Score

App de marcador de padel en horizontal, preparada como PWA instalable.

## Incluye
- Pantalla principal tipo pista con mitad azul y mitad blanca.
- Configuracion separada del marcador.
- Locucion de puntos, juegos, sets y final de partido.
- Sonidos de aplausos al cerrar set y ovacion al final.
- Soporte para pulsador por teclado y prueba de mando Bluetooth/HID compatible.
- Instalacion como app web en movil y tablet.

## Desarrollo local

### Frontend
```powershell
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

### Backend de voz opcional
```powershell
cd backend
npm install
npm run dev
```

## Publicar la app

La forma mas simple es publicar la carpeta `frontend` en un hosting con HTTPS.

### Opcion 1: Vercel
- Importa la carpeta/proyecto `frontend`.
- Build command: `npm run build`
- Output directory: `dist`
- Ya queda preparado con [vercel.json](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\vercel.json)

### Opcion 2: Netlify
- Publica la carpeta `frontend`.
- Build command: `npm run build`
- Publish directory: `dist`
- Ya queda preparado con [netlify.toml](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\netlify.toml) y [public/_redirects](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\public\_redirects)

## Instalarla como app

### iPhone
- Abre la URL publicada en Safari.
- Pulsa `Compartir`.
- Elige `Anadir a pantalla de inicio`.

### Android
- Abre la URL publicada en Chrome.
- Pulsa `Instalar app` si aparece.
- Si no aparece, usa el menu del navegador y busca `Instalar`.

## Mando y pulsador

En [frontend/src/App.jsx](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\src\App.jsx) tienes:
- asignacion por teclas para pulsadores Bluetooth que actuan como teclado
- conexion Bluetooth/HID para navegadores compatibles
- guardado de configuracion en el dispositivo

## Archivos clave de la PWA
- [frontend/public/manifest.webmanifest](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\public\manifest.webmanifest)
- [frontend/public/sw.js](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\public\sw.js)
- [frontend/src/main.jsx](C:\Users\Leuss\Documents\LFCH\programa marcador\liga-fran-checa-puntuacion\liga-fran-checa-scorebot\frontend\src\main.jsx)
