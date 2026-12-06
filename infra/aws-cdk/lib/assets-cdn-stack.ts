import * as cdk from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface VidaLocaAssetsCdnStackProps extends cdk.StackProps {
  monthlyBudgetUsd: number;
}

export class VidaLocaAssetsCdnStack extends cdk.Stack {
  public readonly assetsBucket: s3.Bucket;
  public readonly bedrockMediaBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: VidaLocaAssetsCdnStackProps) {
    super(scope, id, props);

    this.assetsBucket = new s3.Bucket(this, 'AssetsBucket', {
      bucketName: `vidaloca-assets-${this.account}-${this.region}`,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      versioned: false,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.HEAD],
          allowedOrigins: [
            'https://vidaloca.nexusaiholding.com',
            'https://vidaloca-mmorpg.vercel.app',
            'http://localhost:3001',
          ],
          allowedHeaders: ['*'],
          maxAge: 86400,
        },
      ],
    });

    this.bedrockMediaBucket = new s3.Bucket(this, 'BedrockMediaBucket', {
      bucketName: `vidaloca-bedrock-media-${this.account}-us-east-1`,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      lifecycleRules: [
        {
          id: 'ExpireRawBedrockRendersAfter30Days',
          expiration: cdk.Duration.days(30),
        },
      ],
    });

    const responseHeaders = new cloudfront.ResponseHeadersPolicy(
      this,
      'AssetsCorsHeaders',
      {
        comment: 'CORS headers for VidaLoca 3D GLB models and clips',
        corsBehavior: {
          accessControlAllowCredentials: false,
          accessControlAllowHeaders: ['*'],
          accessControlAllowMethods: ['GET', 'HEAD', 'OPTIONS'],
          accessControlAllowOrigins: [
            'https://vidaloca.nexusaiholding.com',
            'https://vidaloca-mmorpg.vercel.app',
            'http://localhost:3001',
          ],
          originOverride: true,
        },
      },
    );

    this.distribution = new cloudfront.Distribution(this, 'AssetsCdn', {
      comment: 'VidaLoca MMORPG 3D GLB models, photorealistic clips, and builds',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.assetsBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: responseHeaders,
        compress: true,
      },
    });

    const subscribers: budgets.CfnBudget.SubscriberProperty[] = [];
    const alertEmail = this.node.tryGetContext('budgetAlertEmail') as
      | string
      | undefined;
    if (alertEmail) {
      subscribers.push({
        subscriptionType: 'EMAIL',
        address: alertEmail,
      });
    }

    if (subscribers.length > 0) {
      new budgets.CfnBudget(this, 'MonthlyCostGuardrail', {
        budget: {
          budgetName: 'vidaloca-monthly-cost-guardrail',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: {
            amount: props.monthlyBudgetUsd,
            unit: 'USD',
          },
        },
        notificationsWithSubscribers: [
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 50,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 80,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
          {
            notification: {
              notificationType: 'FORECASTED',
              comparisonOperator: 'GREATER_THAN',
              threshold: 100,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
        ],
      });
    }

    new cdk.CfnOutput(this, 'AssetsBucketName', {
      value: this.assetsBucket.bucketName,
    });
    new cdk.CfnOutput(this, 'AssetsCdnUrl', {
      value: `https://${this.distribution.distributionDomainName}`,
    });
    new cdk.CfnOutput(this, 'BedrockMediaBucketName', {
      value: this.bedrockMediaBucket.bucketName,
    });
  }
}
