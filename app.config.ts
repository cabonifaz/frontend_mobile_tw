/// <reference types="node" />
import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

/**
 * Configuración de la App Mobile de Total Weight (Servicio de Campo).
 *
 * La URL del backend sale de EXPO_PUBLIC_API_URL: archivo .env en local (Expo Go),
 * o las variables del entorno "preview" en expo.dev para el APK y las actualizaciones. Si apunta a http:// (backend en tu PC),
 * se permite tráfico sin HTTPS en Android; con https:// (Railway) no hace falta.
 */
const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
const permitirHttp = apiUrl.startsWith('http://');

// Desarrollo seguro: la versión de producción nunca viaja sin cifrar (el token y los datos irían en claro).
if (process.env.EAS_BUILD_PROFILE === 'production' && !apiUrl.startsWith('https://')) {
  throw new Error('El build de producción necesita EXPO_PUBLIC_API_URL con https://');
}

/**
 * Proyecto de EAS (expo.dev). Pega aquí el projectId que muestra `npx eas-cli@latest init`.
 * Con esto se habilitan las actualizaciones por internet (EAS Update): se instala
 * UN solo APK y cada avance llega con `npm run actualizar`, sin reinstalar.
 */
const EAS_PROJECT_ID = 'a7b8f297-3a22-4019-a66a-647a0626579b';

/**
 * Versión nativa del APK. Las actualizaciones solo llegan a APKs con la misma versión nativa.
 * Súbela ('2', '3'...) SOLO cuando se agregue una librería nativa (cámara, GPS, etc.):
 * en ese caso hay que generar e instalar un APK nuevo con `npm run apk`.
 */
const VERSION_NATIVA = '9'; // 9: React Native 0.88.2, react-native-screens 4.31 y parches de Expo · 8: SDK 58.1 y parches de las librerías de Expo (expo-doctor), incluye expo-print · 7: reproducir el video de las evidencias en la revisión de informes (expo-video, HU-33) · 6: notificaciones push (expo-notifications + Firebase) · 5: expo-asset (requerido por expo-audio) y SDK 58 alineado · 3: cámara (evidencia y QR) y GPS (HU-05, HU-06, HU-07) · 4: abrir PDF con el lector del teléfono (HU-24, expo-intent-launcher)

/**
 * Variante de la app:
 *  - "development": APK de desarrollo (como Ranked). Se conecta a `npx expo start`
 *    y muestra los cambios en tiempo real. Se instala como "TW Campo (Dev)",
 *    al lado de la app normal (paquete distinto), así no se pisan.
 *  - normal: el APK que recibe los avances con `npm run actualizar`.
 */
const esDesarrollo = process.env.APP_VARIANT === 'development';

/**
 * Notificaciones push en Android (Firebase Cloud Messaging): el archivo google-services.json de la app com.totalweight.campo se descarga de la consola
 * de Firebase y se guarda en la raíz de este proyecto (junto a este archivo). Sin el archivo el APK se compila igual, pero no recibe avisos en la bandeja
 * del teléfono (se siguen viendo en la pestaña Notificaciones). Paso a paso en docs/NOTIFICACIONES_PUSH.md.
 *
 * El archivo NO se sube al repositorio (está en .gitignore). En EAS llega como variable de tipo archivo `GOOGLE_SERVICES_JSON` (EAS la guarda cifrada y en el build
 * `process.env.GOOGLE_SERVICES_JSON` es la ruta del archivo); en tu PC se usa el google-services.json local de la raíz.
 */
const archivoFirebase = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';
const tieneFirebase = existsSync(archivoFirebase);
const paquete = esDesarrollo ? 'com.totalweight.campo.dev' : 'com.totalweight.campo';

const config: ExpoConfig = {
  name: esDesarrollo ? 'TW Campo (Dev)' : 'TW Campo',
  slug: 'tw-campo',
  owner: 'cryjack180305',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'twcampo',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: false,
    bundleIdentifier: paquete,
  },
  android: {
    package: paquete,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    ...(tieneFirebase && !esDesarrollo ? { googleServicesFile: archivoFirebase } : {}),
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-font',
    'expo-updates',
    'expo-dev-client',
    [
      'expo-camera',
      {
        cameraPermission: 'La app usa la cámara para tomar fotos de evidencia y leer el código QR de los equipos.',
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
    [
      // HU-19: consulta por voz al Asistente IA (graba hasta 30 s y la IA del servidor lo transcribe; el audio no se guarda)
      'expo-audio',
      { microphonePermission: 'La app usa el micrófono para que consultes al Asistente IA con tu voz.' },
    ],
    // HU-33: reproducir el video de las evidencias de un informe
    'expo-video',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'La app usa tu ubicación para registrar demoras, validar tu llegada a la planta del cliente y mostrar tu posición a Operaciones mientras tienes un servicio en curso.',
        isAndroidBackgroundLocationEnabled: false,
        isIosBackgroundLocationEnabled: false,
      },
    ],
    [
      // Notificaciones push: cada aviso nuevo llega a la bandeja de notificaciones del teléfono (src/notificaciones)
      'expo-notifications',
      { color: '#0057B8' },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 220,
        resizeMode: 'contain',
        backgroundColor: '#F7F9FC',
      },
    ],
    [
      'expo-build-properties',
      {
        android: { usesCleartextTraffic: permitirHttp },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  runtimeVersion: VERSION_NATIVA,
  ...(EAS_PROJECT_ID
    ? {
        extra: { eas: { projectId: EAS_PROJECT_ID } },
        updates: {
          url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
          // La app busca la actualización al abrirse (ver src/actualizaciones).
          checkAutomatically: 'NEVER' as const,
          fallbackToCacheTimeout: 0,
        },
      }
    : {}),
};

export default config;
