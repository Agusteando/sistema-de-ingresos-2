import { query, runWithBridgeAgentId } from '../utils/db'
import { controlEscolarCentralQuery } from '../utils/control-escolar-central'
import { plantelCandidatesForProjectedScope } from '../../shared/utils/grado'

export default defineEventHandler(async (event) => runWithBridgeAgentId(event.context.dbBridgeAgentId, async () => {
  const user = event.context.user
  const requestId = event.context.auroraRequestId
  if (!user?.hasFinancialAccess) throw createError({ statusCode: 403, message: 'No tiene los permisos necesarios.' })

  const body = await readBody(event)
  const matricula = typeof body?.matricula === 'string' ? body.matricula.trim() : ''
  if (!matricula || body?.confirmed !== true) {
    throw createError({ statusCode: 400, message: 'Matrícula y confirmación requeridas.' })
  }

  const global = user.isSuperAdmin && user.active_plantel === 'GLOBAL'
  const planteles = global ? [] : plantelCandidatesForProjectedScope(user.active_plantel)
  if (!global && !planteles.length) throw createError({ statusCode: 403, message: 'Plantel no autorizado.' })
  const scope = global ? '' : ` AND plantel IN (${planteles.map(() => '?').join(',')})`
  const [student] = await query(`SELECT matricula FROM base WHERE matricula = ?${scope} LIMIT 1`, [matricula, ...planteles])
  if (!student) throw createError({ statusCode: 404, message: 'Alumno no encontrado en el plantel autorizado.' })

  try {
    // The issuer is routing metadata for existing CFDIs, not reusable receiver
    // data. Preserve it and the row; never delete or mutate an invoice or payment.
    await controlEscolarCentralQuery(
      `UPDATE company_data
       SET legal_name = '', tax_id = '', email = '', zip = '',
           tax_system = '', nombreAlumno = '', CURP = '', nivelEducativo = '', autRVOE = '',
           updated_at = CURRENT_TIMESTAMP
       WHERE matricula = ?`,
      [student.matricula],
    )
    console.info('[CFDI] Perfil fiscal restablecido', { requestId, matricula: student.matricula, actor: user.email })
    return { success: true }
  } catch (error) {
    console.error('[CFDI] No se confirmó el restablecimiento fiscal', { requestId, matricula: student.matricula, error })
    throw createError({ statusCode: 503, message: 'No se pudo confirmar el borrado de los datos fiscales. Verifica la conexión e inténtalo de nuevo.', data: { requestId } })
  }
}))
