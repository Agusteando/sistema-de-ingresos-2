// Refresh callbacks may query the ordinary pool while holding an advisory lock.
export const acquireRefreshLockConnection = (pool, timeoutMs = 10_000) => new Promise((resolve, reject) => {
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    reject(Object.assign(new Error('Central refresh lock connection acquisition timed out'), {
      code: 'CENTRAL_REFRESH_LOCK_POOL_TIMEOUT'
    }))
  }, timeoutMs)

  Promise.resolve().then(() => pool.getConnection()).then(connection => {
    clearTimeout(timer)
    if (timedOut) connection.release()
    else resolve(connection)
  }, error => {
    clearTimeout(timer)
    if (!timedOut) reject(error)
  })
})

export const withRefreshLock = async (pool, lockName, waitSeconds, callback, timeoutMs) => {
  const connection = await acquireRefreshLockConnection(pool, timeoutMs)
  let reusable = false
  try {
    const [rows] = await connection.query('SELECT GET_LOCK(?, ?) AS acquired', [lockName, waitSeconds])
    if (Number(rows?.[0]?.acquired || 0) !== 1) {
      reusable = true
      return await callback(false)
    }

    try {
      return await callback(true)
    } finally {
      try {
        const [rows] = await connection.query('SELECT RELEASE_LOCK(?) AS released', [lockName])
        reusable = Number(rows?.[0]?.released || 0) === 1
        if (!reusable) console.warn('[control-escolar-central] refresh lock release not confirmed')
      } catch (error) {
        console.warn('[control-escolar-central] refresh lock release failed', { code: String(error?.code || '') })
      }
    }
  } finally {
    // Never return a session with an uncertain advisory lock to the pool.
    if (reusable) connection.release()
    else connection.destroy()
  }
}
