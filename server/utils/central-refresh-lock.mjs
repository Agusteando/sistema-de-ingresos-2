// Refresh callbacks may query the ordinary pool while holding an advisory lock.
export const withRefreshLock = async (pool, lockName, waitSeconds, callback) => {
  // Match the ordinary pool: wait for capacity without a caller-side deadline.
  const connection = await pool.getConnection()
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
