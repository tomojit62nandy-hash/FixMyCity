export async function configureIntegrations(env = process.env) {
  const enabled = env.ENABLE_EXTERNAL_SERVICES === 'true';
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, GOOGLE_MAPS_BROWSER_KEY, GOOGLE_MAPS_MAP_ID } = env;
  const config = {};
  let cloudinary;
  let sentry;
  if (enabled && CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET) {
    cloudinary = (await import('cloudinary')).v2;
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true,
    });
  }
  if (enabled && GOOGLE_MAPS_BROWSER_KEY) {
    config.maps = { key: GOOGLE_MAPS_BROWSER_KEY, mapId: GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID' };
  }
  if (enabled && env.SENTRY_BROWSER_DSN) config.sentryDsn = env.SENTRY_BROWSER_DSN;
  if (enabled && env.SENTRY_DSN) {
    sentry = await import('@sentry/node');
    sentry.init({
      dsn: env.SENTRY_DSN,
      sendDefaultPii: false,
      defaultIntegrations: false,
      beforeSend(event) {
        delete event.request;
        delete event.user;
        return event;
      },
    });
  }

  return {
    config,
    async savePhoto(id, data, type) {
      if (!cloudinary) return { provider: 'local', data, type };
      const asset = await new Promise((resolve, reject) => {
        cloudinary.uploader.upload_stream(
          { public_id: 'fix-my-city/' + id, resource_type: 'image', type: 'authenticated', timeout: 15000, overwrite: false },
          (error, result) => error ? reject(error) : resolve(result),
        ).end(data);
      });
      return { provider: 'cloudinary', publicId: asset.public_id, format: asset.format, type };
    },
    async readPhoto(photo) {
      if (photo.provider !== 'cloudinary') return photo.data;
      if (!cloudinary) return null;
      const url = cloudinary.utils.private_download_url(photo.publicId, photo.format, {
        resource_type: 'image', type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 60,
      });
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) return null;
      return Buffer.from(await response.arrayBuffer());
    },
    async discardPhoto(photo) {
      if (photo?.provider === 'cloudinary') {
        await cloudinary.uploader.destroy(photo.publicId, { resource_type: 'image', type: 'authenticated', timeout: 10000 });
      }
    },
    captureServerError(error) {
      // Keep raw provider errors, request data, and credentials out of telemetry.
      sentry?.captureException(new Error('Unexpected Fix My City API error', { cause: new Error(error.name) }));
    },
  };
}
