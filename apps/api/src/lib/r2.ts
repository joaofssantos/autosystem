import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from './env.js';

function getR2Client() {
  if (!env.R2_ENDPOINT || !env.R2_ACCESS_KEY || !env.R2_SECRET_KEY) {
    throw new Error('R2 não configurado (R2_ENDPOINT/R2_ACCESS_KEY/R2_SECRET_KEY).');
  }

  return new S3Client({
    region: 'auto',
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY,
      secretAccessKey: env.R2_SECRET_KEY,
    },
  });
}

export async function gerarPresignedUrl(key: string, contentType: string) {
  if (!env.R2_BUCKET) {
    throw new Error('R2 não configurado (R2_BUCKET).');
  }
  if (!env.R2_PUBLIC_URL) {
    throw new Error('R2 não configurado (R2_PUBLIC_URL).');
  }

  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: key,
    ContentType: contentType,
  });

  const presignedUrl = await getSignedUrl(client, command, { expiresIn: 60 * 5 });
  const fileUrl = `${env.R2_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
  return { presignedUrl, fileUrl };
}

export async function uploadObject(params: { key: string; contentType: string; body: Uint8Array }) {
  if (!env.R2_BUCKET) throw new Error('R2 não configurado (R2_BUCKET).');
  if (!env.R2_PUBLIC_URL) throw new Error('R2 não configurado (R2_PUBLIC_URL).');

  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: params.key,
    ContentType: params.contentType,
    Body: params.body,
  });
  await client.send(command);
  const fileUrl = `${env.R2_PUBLIC_URL.replace(/\/$/, '')}/${params.key}`;
  return { fileUrl };
}
