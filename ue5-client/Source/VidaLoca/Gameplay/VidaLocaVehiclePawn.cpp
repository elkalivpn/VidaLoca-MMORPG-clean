#include "VidaLocaVehiclePawn.h"
#include "Camera/CameraComponent.h"
#include "ChaosVehicleMovementComponent.h"
#include "Engine/GameInstance.h"
#include "GameFramework/Controller.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"

AVidaLocaVehiclePawn::AVidaLocaVehiclePawn()
{
	PrimaryActorTick.bCanEverTick = true;

	SpringArm = CreateDefaultSubobject<USpringArmComponent>(TEXT("VehicleSpringArm"));
	SpringArm->SetupAttachment(GetRootComponent());
	SpringArm->TargetArmLength = 520.0f;
	SpringArm->SocketOffset = FVector(0.0f, 0.0f, 130.0f);
	SpringArm->bUsePawnControlRotation = true;
	SpringArm->bEnableCameraLag = true;
	SpringArm->CameraLagSpeed = 9.0f;
	SpringArm->bEnableCameraRotationLag = true;
	SpringArm->CameraRotationLagSpeed = 7.0f;

	VehicleCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("VehicleCamera"));
	VehicleCamera->SetupAttachment(SpringArm, USpringArmComponent::SocketName);
	VehicleCamera->bUsePawnControlRotation = false;
}

void AVidaLocaVehiclePawn::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	const FVector Velocity = GetVelocity();
	const float SpeedCmSec = Velocity.Size2D();
	SpeedKmh = SpeedCmSec * 0.036f;

	const float LateralSpeed = FMath::Abs(FVector::DotProduct(GetActorRightVector(), Velocity));
	const bool bWasDrifting = bIsDrifting;
	bIsDrifting = SpeedKmh > 25.0f && (bHandbrakeActive || LateralSpeed > 260.0f);

	const double NowSec = FPlatformTime::Seconds();
	if (bIsDrifting && (!bWasDrifting || (NowSec - LastDriftSfxSec) > 1.2))
	{
		LastDriftSfxSec = NowSec;
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
			{
				Fx->PlayVehicleDrift(GetWorld(), GetActorLocation());
			}
		}
	}

	if (IsLocallyControlled() && CurrentDriver.IsValid())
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
						TEXT("drive"),
						VehicleId,
						bIsPoliceCruiser ? TEXT("POLICE") : VehicleClass,
						bIsDrifting);
				}
			}
		}
	}
}

void AVidaLocaVehiclePawn::ApplyThrottleAndBrake(float AxisValue)
{
	UChaosVehicleMovementComponent* MoveComp = GetVehicleMovementComponent();
	if (!MoveComp)
	{
		return;
	}
	if (AxisValue >= 0.0f)
	{
		ThrottleInput = FMath::Clamp(AxisValue, 0.0f, 1.0f);
		BrakeInput = 0.0f;
	}
	else
	{
		ThrottleInput = 0.0f;
		BrakeInput = FMath::Clamp(-AxisValue, 0.0f, 1.0f);
	}
	MoveComp->SetThrottleInput(ThrottleInput);
	MoveComp->SetBrakeInput(BrakeInput);
}

void AVidaLocaVehiclePawn::ApplySteering(float AxisValue)
{
	SteeringInput = FMath::Clamp(AxisValue, -1.0f, 1.0f);
	if (UChaosVehicleMovementComponent* MoveComp = GetVehicleMovementComponent())
	{
		MoveComp->SetSteeringInput(SteeringInput);
	}
}

void AVidaLocaVehiclePawn::SetHandbrake(bool bPressed)
{
	bHandbrakeActive = bPressed;
	if (UChaosVehicleMovementComponent* MoveComp = GetVehicleMovementComponent())
	{
		MoveComp->SetHandbrakeInput(bPressed);
	}
}

void AVidaLocaVehiclePawn::AddCameraLookInput(const FVector2D& LookAxis)
{
	AddControllerYawInput(LookAxis.X);
	AddControllerPitchInput(-LookAxis.Y);
}

void AVidaLocaVehiclePawn::ToggleSiren()
{
	if (!bIsPoliceCruiser)
	{
		return;
	}
	bSirenActive = !bSirenActive;
}

bool AVidaLocaVehiclePawn::EnterVehicle(AVidaLocaCharacter* Driver)
{
	if (!Driver || CurrentDriver.IsValid())
	{
		return false;
	}

	AController* DriverController = Driver->GetController();
	if (!DriverController)
	{
		return false;
	}

	CurrentDriver = Driver;
	Driver->SetDrivingVehicle(this);
	Driver->SetActorHiddenInGame(true);
	Driver->SetActorEnableCollision(false);
	Driver->AttachToActor(this, FAttachmentTransformRules::KeepWorldTransform);
	DriverController->Possess(this);
	return true;
}

void AVidaLocaVehiclePawn::NotifyHit(
	UPrimitiveComponent* MyComp,
	AActor* Other,
	UPrimitiveComponent* OtherComp,
	bool bSelfMoved,
	FVector HitLocation,
	FVector HitNormal,
	FVector NormalImpulse,
	const FHitResult& Hit)
{
	Super::NotifyHit(MyComp, Other, OtherComp, bSelfMoved, HitLocation, HitNormal, NormalImpulse, Hit);
	const double NowSec = FPlatformTime::Seconds();
	if (SpeedKmh >= 22.0f && (NowSec - LastCrashSfxSec) >= 0.45)
	{
		LastCrashSfxSec = NowSec;
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
			{
				Fx->PlayVehicleCrash(GetWorld(), HitLocation, SpeedKmh);
			}
		}
	}
}

bool AVidaLocaVehiclePawn::ExitVehicle()
{
	AVidaLocaCharacter* Driver = CurrentDriver.Get();
	AController* PC = GetController();
	if (!Driver || !PC)
	{
		return false;
	}

	ApplyThrottleAndBrake(0.0f);
	ApplySteering(0.0f);
	SetHandbrake(false);

	const FVector SafeExitLoc = GetActorTransform().TransformPosition(ExitOffset);
	Driver->DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
	Driver->SetActorLocationAndRotation(SafeExitLoc, FRotator(0.0f, GetActorRotation().Yaw, 0.0f));
	Driver->SetActorHiddenInGame(false);
	Driver->SetActorEnableCollision(true);
	Driver->SetDrivingVehicle(nullptr);

	CurrentDriver.Reset();
	PC->Possess(Driver);
	return true;
}

void AVidaLocaVehiclePawn::NotifyHit(
	UPrimitiveComponent* MyComp,
	AActor* Other,
	UPrimitiveComponent* OtherComp,
	bool bSelfMoved,
	FVector HitLocation,
	FVector HitNormal,
	FVector NormalImpulse,
	const FHitResult& Hit)
{
	Super::NotifyHit(MyComp, Other, OtherComp, bSelfMoved, HitLocation, HitNormal, NormalImpulse, Hit);
	const double NowSec = FPlatformTime::Seconds();
	if (SpeedKmh >= 22.0f && (NowSec - LastCrashSfxSec) >= 0.45)
	{
		LastCrashSfxSec = NowSec;
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
			{
				Fx->PlayVehicleCrash(GetWorld(), HitLocation, SpeedKmh);
			}
		}
	}
}
