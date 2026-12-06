import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export class VidaLocaBedrockMediaStack extends cdk.Stack {
  public readonly bedrockMediaBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    this.bedrockMediaBucket = new s3.Bucket(this, 'BedrockMediaBucket', {
      bucketName: `vidaloca-bedrock-media-${this.account}-${this.region}`,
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

    new cdk.CfnOutput(this, 'BedrockMediaBucketName', {
      value: this.bedrockMediaBucket.bucketName,
    });
  }
}
