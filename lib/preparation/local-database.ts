import { localClaims, localDevelopment } from '../auth/local-development';
const { Pool } = require('pg');
let pool: any;
export async function localRPC(name: string, params: Record<string, unknown>) {
  if (!localDevelopment()) throw Error('Local development is disabled');
  if (!/^milqa_[a-z_]+$/.test(name) || Object.keys(params).some(key=> !/^p_[a-z_]+$/.test(key))) throw Error('Invalid local RPC');
  pool ??= new Pool({connectionString: process.env.MILQA_LOCAL_DATABASE_URL, max: 3});
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(localClaims())]);
    await client.query('set local role authenticated');
    const keys = Object.keys(params);
    const args = keys.map((key,index)=>`${key} => $${index+1}`).join(',');
    const result = await client.query(`select public.${name}(${args}) as data`,Object.values(params));
    await client.query('commit');
    return {data: result.rows[0].data, error: null};
  } catch (error) {
    await client.query('rollback');
    return {data: null, error: error as {code?: string}};
  } finally {client.release();}
}
