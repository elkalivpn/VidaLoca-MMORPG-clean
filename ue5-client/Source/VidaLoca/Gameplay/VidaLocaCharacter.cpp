#include "VidaLocaCharacter.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Kismet/GameplayStatics.h"
#include "Network/VidaLocaRealtimeSubsystem.h"

AVidaLocaCharacter::AVidaLocaCharacter()
{
	PrimaryActorTick.bCanEverTick = true;

	GetCapsuleComponent()->InitCapsuleSize(38.0f, 92.0f);

	bUseControllerRotationPitch = false;
	bUseControllerRotationYaw = false;
	bUseControllerRotationRoll = false;

	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	MoveComp->bOrientRotationToMovement = true;
	MoveComp->RotationRate = FRotator(0.0f, 540.0f, 0.0f);
	MoveComp->MaxWalkSpeed = WalkSpeed;
	MoveComp->BrakingDecelerationWalking = 1800.0f;

	CameraBoom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraBoom"));
	CameraBoom->SetupAttachment(RootComponent);
	CameraBoom->TargetArmLength = DefaultArmLength;
	CameraBoom->SocketOffset = DefaultSocketOffset;
	CameraBoom->bUsePawnControlRotation = true;
	CameraBoom->bEnableCameraLag = true;
	CameraBoom->CameraLagSpeed = 12.0f;

	FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
	FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
	FollowCamera->bUsePawnControlRotation = false;
}

void AVidaLocaCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	if (bIsRemoteProxy)
	{
		if (bHasRemoteTarget)
		{
			const FVector NewLoc = FMath::VInterpTo(GetActorLocation(), RemoteTargetLocation, DeltaSeconds, 12.0f);
			const FRotator NewRot = FMath::RInterpTo(GetActorRotation(), FRotator(0.0f, RemoteTargetYaw, 0.0f), DeltaSeconds, 14.0f);
			SetActorLocationAndRotation(NewLoc, NewRot, false);
		}
		return;
	}

	const float TargetArm = bIsAiming ? AimArmLength : DefaultArmLength;
	const FVector TargetOffset = bIsAiming ? AimSocketOffset : DefaultSocketOffset;
	CameraBoom->TargetArmLength = FMath::FInterpTo(CameraBoom->TargetArmLength, TargetArm, DeltaSeconds, 12.0f);
	CameraBoom->SocketOffset = FMath::VInterpTo(CameraBoom->SocketOffset, TargetOffset, DeltaSeconds, 12.0f);

	if (IsLocallyControlled())
	{
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
			{
				if (Rt->IsConnected())
				{
					Rt->SendPlayerMove(
						GetActorLocation(),
						GetActorRotation().Yaw,
						ResolveCurrentAnimName());
				}
			}
		}
	}
}

void AVidaLocaCharacter::SetAiming(bool bEnable)
{
	bIsAiming = bEnable;
	bUseControllerRotationYaw = bEnable;
	GetCharacterMovement()->bOrientRotationToMovement = !bEnable;
}

void AVidaLocaCharacter::SetSprinting(bool bEnable)
{
	bIsSprinting = bEnable;
	GetCharacterMovement()->MaxWalkSpeed = bEnable ? SprintSpeed : WalkSpeed;
}

void AVidaLocaCharacter::FireEquippedWeapon()
{
	if (bIsRemoteProxy)
	{
		return;
	}

	const FVector MuzzleLoc = GetMesh()->DoesSocketExist(WeaponSocketName)
		? GetMesh()->GetSocketLocation(WeaponSocketName)
		: GetActorLocation() + GetActorForwardVector() * 65.0f + FVector(0.0f, 0.0f, 45.0f);
	const FVector AimDir = FollowCamera ? FollowCamera->GetForwardVector() : GetActorForwardVector();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->SendCombatFire(MuzzleLoc, AimDir, EquippedWeaponType);
		}
	}
}

void AVidaLocaCharacter::ConfigureAsRemoteProxy(const FString& InPlayerId, const FString& InDisplayName)
{
	bIsRemoteProxy = true;
	RemotePlayerId = InPlayerId;
	RemoteDisplayName = InDisplayName;
	if (CameraBoom)
	{
		CameraBoom->SetActive(false);
	}
	if (FollowCamera)
	{
		FollowCamera->SetActive(false);
	}
	GetCharacterMovement()->DisableMovement();
}

void AVidaLocaCharacter::SetRemoteTargetState(const FVidaLocaRemotePlayer& RemoteState)
{
	RemoteTargetLocation = RemoteState.Location;
	RemoteTargetYaw = RemoteState.YawDegrees;
	bHasRemoteTarget = true;
}

FString AVidaLocaCharacter::ResolveCurrentAnimName() const
{
	const float Speed2D = GetVelocity().Size2D();
	if (Speed2D < 15.0f)
	{
		return TEXT("idle");
	}
	return bIsSprinting ? TEXT("run") : TEXT("walk");
}
