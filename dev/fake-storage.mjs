// Credential-free, process-local Storage SDK fake; never packaged in functions/.
export function createFakeStorage() {
  const objects = new Map();
  const calls = [];
  return {
    objects,
    calls,
    async upload(path, bytes, { contentType, upsert = false } = {}) {
      calls.push({ method: 'upload', path, contentType, upsert });
      if (!upsert && objects.has(path)) throw Error('object already exists');
      if (!(bytes instanceof Uint8Array)) throw Error('expected bytes');
      objects.set(path, { bytes: bytes.slice(), contentType });
      return { path };
    },
    async download(path) {
      calls.push({ method: 'download', path });
      const object = objects.get(path);
      if (!object) throw Error('object not found');
      return new Response(object.bytes.slice(), {
        headers: {
          'content-type': object.contentType,
          // Deliberately unsafe provider metadata: the handler must not relay it.
          'x-provider-path': path,
          'content-disposition': `attachment; filename="${path}"`,
          'set-cookie': 'provider-only=fake',
        },
      });
    },
    async remove(paths) {
      calls.push({ method: 'remove', paths: [...paths] });
      for (const path of paths) objects.delete(path);
      return paths.map((path) => ({ name: path }));
    },
  };
}
