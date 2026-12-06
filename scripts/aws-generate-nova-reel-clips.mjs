#!/usr/bin/env node
/**
 * Cost-guarded Amazon Bedrock Nova Reel image-to-video generator for VidaLoca MMORPG.
 * Uses the 4 photorealistic Spanish flagship artworks as seed frames (1280x720)
 * to generate real motion cinematic MP4 clips with zero blocky 3D placeholders.
 *
 * Usage:
 *   node scripts/aws-generate-nova-reel-clips.mjs --dry-run
 *   node scripts/aws-generate-nova-reel-clips.mjs --bucket vidaloca-bedrock-media-683829161177-us-east-1 --scene madrid-hero
 *   node scripts/aws-generate-nova-reel-clips.mjs --bucket <bucket> --scene all
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROFILE = process.env.AWS_PROFILE || 'vidaloca';
const REGION = process.env.BEDROCK_REGION || 'us-east-1';
const MODEL_ID = process.env.NOVA_REEL_MODEL || 'amazon.nova-reel-v1:1';
const ESTIMATED_USD_PER_CLIP = 0.48;

const SCENES = [
  {
    id: 'madrid-hero',
    image: 'client/public/images/madrid-hero.jpg',
    output: 'client/public/clips/madrid-hero.mp4',
    prompt:
      'Photorealistic Unreal Engine 5 night cinema shot in Madrid Gran Via under rain, matte black supercar drifting around wet cobblestone bend with glowing red tail-light trails, reflections on wet asphalt, realistic pedestrians with umbrellas, 24fps filmic camera tracking smoothly.',
  },
  {
    id: 'marbella-banus',
    image: 'client/public/images/marbella-banus.jpg',
    output: 'client/public/clips/marbella-banus.mp4',
    prompt:
      'Photorealistic nocturnal luxury harbor in Puerto Banus Marbella, superyachts gently bobbing on calm reflective water, warm golden dock lights, exotic sports cars and motorcycles parked along palm promenade, realistic nightlife guests strolling, smooth dolly shot.',
  },
  {
    id: 'barcelona-chase',
    image: 'client/public/images/barcelona-chase.jpg',
    output: 'client/public/clips/barcelona-chase.mp4',
    prompt:
      'Photorealistic action pursuit in narrow wet stone street of Barcelona Gothic Quarter at night, Spanish police SUV with flashing blue and red sirens chasing a black 4x4 and red sportbike rider, mist and wet cobble reflections, dynamic handheld cinema camera.',
  },
  {
    id: 'valencia-fleet',
    image: 'client/public/images/valencia-fleet.jpg',
    output: 'client/public/clips/valencia-fleet.mp4',
    prompt:
      'Photorealistic twilight tactical operation at Valencia City of Arts and Sciences, dark twin-engine helicopter flying overhead with searchlight sweeping across futuristic illuminated water pools, armored truck and ATV convoy speeding across bridge.',
  },
];

function parseArgs(argv) {
  const args = { dryRun: false, scene: 'all', bucket: '', model: MODEL_ID };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--scene' && argv[i + 1]) args.scene = argv[++i];
    else if (a === '--bucket' && argv[i + 1]) args.bucket = argv[++i];
    else if (a === '--model' && argv[i + 1]) args.model = argv[++i];
  }
  return args;
}

function runAws(awsArgs) {
  const env = { ...process.env };
  delete env.AWS_BEARER_TOKEN_BEDROCK;
  const out = execFileSync(
    'aws',
    [...awsArgs, '--profile', PROFILE, '--region', REGION, '--output', 'json'],
    { env, encoding: 'utf8' },
  );
  return JSON.parse(out);
}

function prepareSeedBase64(imagePath) {
  const tmpSeed = `/tmp/vidaloca_seed_${path.basename(imagePath, '.jpg')}_1280x720.jpg`;
  execFileSync('ffmpeg', [
    '-y',
    '-i',
    imagePath,
    '-vf',
    'crop=1364:768:6:0,scale=1280:720',
    '-q:v',
    '2',
    tmpSeed,
  ], { stdio: 'ignore' });
  return fs.readFileSync(tmpSeed).toString('base64');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = parseArgs(process.argv);
  const targets =
    args.scene === 'all'
      ? SCENES
      : SCENES.filter((s) => s.id === args.scene);

  if (targets.length === 0) {
    console.error(`Unknown scene "${args.scene}". Valid: all, ${SCENES.map((s) => s.id).join(', ')}`);
    process.exit(1);
  }

  const estCost = (targets.length * ESTIMATED_USD_PER_CLIP).toFixed(2);
  console.log(
    JSON.stringify(
      {
        profile: PROFILE,
        region: REGION,
        model: args.model,
        scenes: targets.map((t) => t.id),
        estimatedCostUsd: Number(estCost),
        dryRun: args.dryRun,
      },
      null,
      2,
    ),
  );

  if (args.dryRun) {
    console.log('Dry run complete. No AWS Bedrock charges incurred.');
    return;
  }

  if (!args.bucket) {
    console.error('Missing --bucket <s3-bucket-in-us-east-1>. Deploy VidaLocaAssetsCdnStack first.');
    process.exit(1);
  }

  for (const scene of targets) {
    console.log(`Starting Nova Reel async render for ${scene.id}...`);
    const base64Img = prepareSeedBase64(scene.image);
    const modelInput = {
      taskType: 'TEXT_VIDEO',
      textToVideoParams: {
        text: scene.prompt,
        images: [{ format: 'jpeg', source: { bytes: base64Img } }],
      },
      videoGenerationConfig: {
        durationSeconds: 6,
        fps: 24,
        dimension: '1280x720',
      },
    };

    const started = runAws([
      'bedrock-runtime',
      'start-async-invoke',
      '--model-id',
      args.model,
      '--model-input',
      JSON.stringify(modelInput),
      '--output-data-config',
      JSON.stringify({ s3OutputDataConfig: { s3Uri: `s3://${args.bucket}/nova-reel/${scene.id}/` } }),
    ]);

    const arn = started.invocationArn;
    console.log(`Job queued: ${arn}`);

    let status = 'InProgress';
    let s3OutputUri = '';
    while (status === 'InProgress') {
      await sleep(10000);
      const job = runAws(['bedrock-runtime', 'get-async-invoke', '--invocation-arn', arn]);
      status = job.status;
      s3OutputUri = job.outputDataConfig?.s3OutputDataConfig?.s3Uri || '';
      console.log(`  [${scene.id}] status=${status}`);
      if (status === 'Failed') {
        throw new Error(`Bedrock job failed for ${scene.id}: ${job.failureMessage || 'unknown'}`);
      }
    }

    const remoteMp4 = `${s3OutputUri.replace(/\/+$/, '')}/output.mp4`;
    const env = { ...process.env };
    delete env.AWS_BEARER_TOKEN_BEDROCK;
    execFileSync('aws', ['s3', 'cp', remoteMp4, scene.output, '--profile', PROFILE, '--region', REGION], {
      env,
      stdio: 'inherit',
    });
    console.log(`Saved photorealistic clip -> ${scene.output}`);
  }
}

await main();
