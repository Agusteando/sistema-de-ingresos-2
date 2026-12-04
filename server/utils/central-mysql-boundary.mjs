// Hard invariant: central SQL is a cloud-only capability. Check before pool
// construction or cached pool/column access; never inspect central credentials locally.
export function assertCloudCentralMysql(localRuntime) {
  if (localRuntime) {
    throw Object.assign(new Error('Aurora Local no permite conexiones directas al MySQL central.'), {
      code: 'LOCAL_CENTRAL_MYSQL_DISABLED',
      statusCode: 503
    })
  }
}
