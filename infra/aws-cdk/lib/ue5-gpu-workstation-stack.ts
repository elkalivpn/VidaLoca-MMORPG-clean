import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface VidaLocaUe5GpuWorkstationStackProps extends cdk.StackProps {
  assetsBucketName: string;
}

export class VidaLocaUe5GpuWorkstationStack extends cdk.Stack {
  public readonly instance: ec2.Instance;

  constructor(
    scope: Construct,
    id: string,
    props: VidaLocaUe5GpuWorkstationStackProps,
  ) {
    super(scope, id, props);

    const assetsBucket = s3.Bucket.fromBucketName(
      this,
      'AssetsBucket',
      props.assetsBucketName,
    );

    const vpc = new ec2.Vpc(this, 'Ue5GpuVpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: 'PublicZeroNatSubnet',
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    const sg = new ec2.SecurityGroup(this, 'Ue5GpuSg', {
      vpc,
      description: 'VidaLoca UE5 GPU workstation (SSM access only, no inbound SSH/RDP)',
      allowAllOutbound: true,
    });

    const role = new iam.Role(this, 'Ue5GpuRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'Role for VidaLoca UE 5.5 GPU workstation with SSM and S3 asset sync',
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          'AmazonSSMManagedInstanceCore',
        ),
      ],
    });
    assetsBucket.grantReadWrite(role);

    const machineImage = ec2.MachineImage.latestWindows(
      ec2.WindowsVersion.WINDOWS_SERVER_2022_ENGLISH_FULL_BASE,
    );

    this.instance = new ec2.Instance(this, 'Ue5GpuInstance', {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: sg,
      role,
      instanceType: new ec2.InstanceType('g5.2xlarge'),
      machineImage,
      blockDevices: [
        {
          deviceName: '/dev/sda1',
          volume: ec2.BlockDeviceVolume.ebs(300, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
            encrypted: true,
            deleteOnTermination: false,
          }),
        },
      ],
    });

    const idleAlarm = new cloudwatch.Alarm(this, 'Ue5GpuIdleAutoStopAlarm', {
      alarmName: 'vidaloca-ue5-gpu-idle-auto-stop',
      alarmDescription:
        'Stop g5.2xlarge automatically when CPU stays below 5 percent for 45 minutes',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/EC2',
        metricName: 'CPUUtilization',
        dimensionsMap: {
          InstanceId: this.instance.instanceId,
        },
        statistic: 'Average',
        period: cdk.Duration.minutes(15),
      }),
      threshold: 5,
      evaluationPeriods: 3,
      comparisonOperator:
        cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    idleAlarm.addAlarmAction(new cwActions.Ec2Action(cwActions.Ec2InstanceAction.STOP));

    new cdk.CfnOutput(this, 'Ue5GpuInstanceId', {
      value: this.instance.instanceId,
    });
    new cdk.CfnOutput(this, 'SsmStartSessionCommand', {
      value: `aws ssm start-session --target ${this.instance.instanceId} --profile vidaloca --region ${this.region}`,
    });
  }
}
