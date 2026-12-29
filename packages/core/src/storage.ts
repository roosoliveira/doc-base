import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, CreateBucketCommand, HeadBucketCommand, ListObjectsV2Command, DeleteObjectsCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let client: S3Client | null = null;
const bucket = () => process.env.S3_BUCKET ?? 'docbase';

export function s3(): S3Client {
  if (!client) {
    client = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION ?? 'auto',
      forcePathStyle: true,
      // URLs pré-assinadas sem checksum embutido (o navegador não envia CRC32)
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? '', secretAccessKey: process.env.S3_SECRET_KEY ?? '' },
    });
  }
  return client;
}

export async function ensureBucket() {
  try { await s3().send(new HeadBucketCommand({ Bucket: bucket() })); }
  catch { await s3().send(new CreateBucketCommand({ Bucket: bucket() })); }
  try {
    await s3().send(new PutBucketCorsCommand({ Bucket: bucket(), CORSConfiguration: { CORSRules: [{
      AllowedOrigins: [process.env.APP_URL ?? '*'], AllowedMethods: ['PUT', 'GET'], AllowedHeaders: ['*'], MaxAgeSeconds: 3600,
    }] } }));
  } catch { /* nem todo provedor S3 suporta CORS via API */ }
}

/** Chave sempre prefixada pela Empresa: facilita o expurgo total */
export const tenantKey = (tenantId: string, ...parts: string[]) => [tenantId, ...parts].join('/');

export function presignPut(key: string, contentType: string, expiresIn = 600) {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType }), { expiresIn });
}
export function presignGet(key: string, expiresIn = 300, filename?: string) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key, ...(filename ? { ResponseContentDisposition: `attachment; filename="${filename}"` } : {}) }), { expiresIn });
}
export async function putObject(key: string, body: Buffer | Uint8Array | string, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
}
export async function getObject(key: string): Promise<Buffer> {
  const r = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  return Buffer.from(await r.Body!.transformToByteArray());
}
export async function headObject(key: string) {
  try {
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: r.ContentLength ?? 0, contentType: r.ContentType };
  } catch { return null; }
}
export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
/** Remove todos os objetos com o prefixo (expurgo de Empresa) */
export async function deletePrefix(prefix: string) {
  let token: string | undefined;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
    const keys = (r.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (keys.length) await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: keys } }));
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
}
