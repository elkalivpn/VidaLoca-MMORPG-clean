#!/usr/bin/env bash
set -euo pipefail

PROFILE="${AWS_PROFILE:-vidaloca-aws}"
REGION="${AWS_REGION:-eu-west-1}"
STACK_NAME="${STACK_NAME:-vidaloca-ue5-workstation}"
INSTANCE_TYPE="${INSTANCE_TYPE:-g5.2xlarge}"
VOLUME_GB="${VOLUME_GB:-250}"
KEY_NAME="${KEY_NAME:-vidaloca-ue5-gpu}"
KEY_PATH="${KEY_PATH:-$HOME/.ssh/${KEY_NAME}.pem}"
TEMPLATE_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/infra/aws/ue5-gpu-workstation.yaml"

usage() {
  cat <<EOF
Usage: $(basename "$0") <deploy|status|start|stop|password|update-ip|resize|destroy>

Environment overrides:
  AWS_PROFILE    (default: vidaloca-aws)
  AWS_REGION     (default: eu-west-1)
  STACK_NAME     (default: vidaloca-ue5-workstation)
  INSTANCE_TYPE  (default: g5.2xlarge | c6i.4xlarge | m6i.4xlarge | c6i.2xlarge | g5.xlarge | g6.2xlarge | g4dn.2xlarge)
  VOLUME_GB      (default: 250)
  KEY_NAME       (default: vidaloca-ue5-gpu)
EOF
}

require_aws_auth() {
  aws sts get-caller-identity --profile "$PROFILE" --region "$REGION" --output json >/dev/null
}

get_stack_output() {
  local key="$1"
  aws cloudformation describe-stacks \
    --profile "$PROFILE" \
    --region "$REGION" \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue | [0]" \
    --output text
}

resolve_my_cidr() {
  local ip
  ip="$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')"
  if [[ ! "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    echo "Failed to resolve valid public IPv4 address: '$ip'" >&2
    exit 1
  fi
  echo "${ip}/32"
}

cmd="${1:-}"
case "$cmd" in
  deploy)
    require_aws_auth
    echo "==> Checking EC2 GPU On-Demand vCPU quota in $REGION..."
    aws service-quotas get-service-quota \
      --profile "$PROFILE" \
      --region "$REGION" \
      --service-code ec2 \
      --quota-code L-DB2E81BA \
      --query 'Quota.{Name:QuotaName,Value:Value}' \
      --output table || true

    VPC_ID="$(aws ec2 describe-vpcs \
      --profile "$PROFILE" \
      --region "$REGION" \
      --filters Name=isDefault,Values=true \
      --query 'Vpcs[0].VpcId' \
      --output text)"
    if [[ -z "$VPC_ID" || "$VPC_ID" == "None" ]]; then
      echo "No default VPC found in $REGION. Pass VPC/Subnet manually or create default VPC first." >&2
      exit 1
    fi

    if [[ -z "${SUBNET_ID:-}" ]]; then
      SUBNET_ID="$(aws ec2 describe-subnets \
        --profile "$PROFILE" \
        --region "$REGION" \
        --filters "Name=vpc-id,Values=$VPC_ID" "Name=map-public-ip-on-launch,Values=true" \
        --query 'sort_by(Subnets, &AvailabilityZone)[0].SubnetId' \
        --output text)"
    fi
    if [[ -z "$SUBNET_ID" || "$SUBNET_ID" == "None" ]]; then
      echo "No public subnet found in VPC $VPC_ID ($REGION)." >&2
      exit 1
    fi

    MY_CIDR="$(resolve_my_cidr)"
    mkdir -p "$(dirname "$KEY_PATH")"
    if ! aws ec2 describe-key-pairs --profile "$PROFILE" --region "$REGION" --key-names "$KEY_NAME" >/dev/null 2>&1; then
      echo "==> Creating EC2 key pair $KEY_NAME at $KEY_PATH..."
      aws ec2 create-key-pair \
        --profile "$PROFILE" \
        --region "$REGION" \
        --key-name "$KEY_NAME" \
        --query 'KeyMaterial' \
        --output text > "$KEY_PATH"
      chmod 400 "$KEY_PATH"
    fi

    echo "==> Validating CloudFormation template..."
    aws cloudformation validate-template \
      --profile "$PROFILE" \
      --region "$REGION" \
      --template-body "file://${TEMPLATE_PATH}" >/dev/null

    echo "==> Deploying stack $STACK_NAME ($INSTANCE_TYPE, ${VOLUME_GB} GiB gp3, allowed IP $MY_CIDR)..."
    aws cloudformation deploy \
      --profile "$PROFILE" \
      --region "$REGION" \
      --stack-name "$STACK_NAME" \
      --template-file "$TEMPLATE_PATH" \
      --capabilities CAPABILITY_NAMED_IAM \
      --parameter-overrides \
        "VpcId=${VPC_ID}" \
        "SubnetId=${SUBNET_ID}" \
        "AllowedIpCidr=${MY_CIDR}" \
        "InstanceType=${INSTANCE_TYPE}" \
        "RootVolumeSizeGb=${VOLUME_GB}" \
        "KeyPairName=${KEY_NAME}"

    INSTANCE_ID="$(get_stack_output InstanceId)"
    PUBLIC_IP="$(aws ec2 describe-instances \
      --profile "$PROFILE" \
      --region "$REGION" \
      --instance-ids "$INSTANCE_ID" \
      --query 'Reservations[0].Instances[0].PublicIpAddress' \
      --output text)"
    echo "Workstation deployed:"
    echo "  InstanceId: $INSTANCE_ID"
    echo "  PublicIp:   $PUBLIC_IP"
    echo "  RDP:        ${PUBLIC_IP}:3389 (Windows App -> Administrator)"
    echo "  Note: Wait ~5 min for Windows password & bootstrap log, then run: $0 password"
    ;;

  status)
    require_aws_auth
    INSTANCE_ID="$(get_stack_output InstanceId)"
    aws ec2 describe-instances \
      --profile "$PROFILE" \
      --region "$REGION" \
      --instance-ids "$INSTANCE_ID" \
      --query 'Reservations[0].Instances[0].{InstanceId:InstanceId,Type:InstanceType,State:State.Name,PublicIp:PublicIpAddress}' \
      --output table
    ;;

  start)
    require_aws_auth
    INSTANCE_ID="$(get_stack_output InstanceId)"
    aws ec2 start-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" >/dev/null
    aws ec2 wait instance-running --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID"
    PUBLIC_IP="$(aws ec2 describe-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)"
    echo "Started $INSTANCE_ID -> RDP ${PUBLIC_IP}:3389"
    ;;

  stop)
    require_aws_auth
    INSTANCE_ID="$(get_stack_output InstanceId)"
    aws ec2 stop-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" >/dev/null
    echo "Stopping $INSTANCE_ID (compute billing pauses once stopped)."
    ;;

  password)
    require_aws_auth
    INSTANCE_ID="$(get_stack_output InstanceId)"
    if [[ ! -f "$KEY_PATH" ]]; then
      echo "Private key not found at $KEY_PATH" >&2
      exit 1
    fi
    aws ec2 get-password-data \
      --profile "$PROFILE" \
      --region "$REGION" \
      --instance-id "$INSTANCE_ID" \
      --priv-launch-key "$KEY_PATH" \
      --query 'PasswordData' \
      --output text
    ;;

  update-ip)
    require_aws_auth
    MY_CIDR="$(resolve_my_cidr)"
    echo "==> Updating stack $STACK_NAME AllowedIpCidr to $MY_CIDR..."
    aws cloudformation update-stack \
      --profile "$PROFILE" \
      --region "$REGION" \
      --stack-name "$STACK_NAME" \
      --use-previous-template \
      --capabilities CAPABILITY_NAMED_IAM \
      --parameters \
        ParameterKey=VpcId,UsePreviousValue=true \
        ParameterKey=SubnetId,UsePreviousValue=true \
        ParameterKey=AllowedIpCidr,ParameterValue="${MY_CIDR}" \
        ParameterKey=InstanceType,UsePreviousValue=true \
        ParameterKey=RootVolumeSizeGb,UsePreviousValue=true \
        ParameterKey=KeyPairName,UsePreviousValue=true \
        ParameterKey=WindowsAmiId,UsePreviousValue=true \
        ParameterKey=RepoUrl,UsePreviousValue=true
    aws cloudformation wait stack-update-complete --profile "$PROFILE" --region "$REGION" --stack-name "$STACK_NAME"
    echo "Updated AllowedIpCidr to $MY_CIDR."
    ;;

  resize)
    require_aws_auth
    NEW_TYPE="${2:-}"
    case "$NEW_TYPE" in
      c6i.4xlarge|m6i.4xlarge|c6i.2xlarge|g5.xlarge|g5.2xlarge|g6.2xlarge|g4dn.2xlarge) ;;
      *)
        echo "Usage: $(basename "$0") resize <c6i.4xlarge|m6i.4xlarge|c6i.2xlarge|g5.xlarge|g5.2xlarge|g6.2xlarge|g4dn.2xlarge>" >&2
        exit 1
        ;;
    esac
    INSTANCE_ID="$(get_stack_output InstanceId)"
    STATE="$(aws ec2 describe-instances \
      --profile "$PROFILE" \
      --region "$REGION" \
      --instance-ids "$INSTANCE_ID" \
      --query 'Reservations[0].Instances[0].State.Name' \
      --output text)"
    if [[ "$STATE" == "running" ]]; then
      echo "==> Stopping $INSTANCE_ID before resizing to $NEW_TYPE..."
      aws ec2 stop-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" >/dev/null
      aws ec2 wait instance-stopped --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID"
    fi
    echo "==> Updating CloudFormation stack $STACK_NAME InstanceType to $NEW_TYPE..."
    aws cloudformation update-stack \
      --profile "$PROFILE" \
      --region "$REGION" \
      --stack-name "$STACK_NAME" \
      --use-previous-template \
      --capabilities CAPABILITY_NAMED_IAM \
      --parameters \
        ParameterKey=VpcId,UsePreviousValue=true \
        ParameterKey=SubnetId,UsePreviousValue=true \
        ParameterKey=AllowedIpCidr,UsePreviousValue=true \
        ParameterKey=InstanceType,ParameterValue="${NEW_TYPE}" \
        ParameterKey=RootVolumeSizeGb,UsePreviousValue=true \
        ParameterKey=KeyPairName,UsePreviousValue=true \
        ParameterKey=WindowsAmiId,UsePreviousValue=true \
        ParameterKey=RepoUrl,UsePreviousValue=true
    aws cloudformation wait stack-update-complete --profile "$PROFILE" --region "$REGION" --stack-name "$STACK_NAME"
    echo "==> Starting $INSTANCE_ID ($NEW_TYPE)..."
    aws ec2 start-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" >/dev/null
    aws ec2 wait instance-running --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID"
    PUBLIC_IP="$(aws ec2 describe-instances --profile "$PROFILE" --region "$REGION" --instance-ids "$INSTANCE_ID" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)"
    echo "Resized $INSTANCE_ID to $NEW_TYPE -> RDP ${PUBLIC_IP}:3389"
    ;;

  destroy)
    require_aws_auth
    aws cloudformation delete-stack --profile "$PROFILE" --region "$REGION" --stack-name "$STACK_NAME"
    echo "Delete requested for $STACK_NAME."
    ;;

  *)
    usage
    exit 1
    ;;
esac
