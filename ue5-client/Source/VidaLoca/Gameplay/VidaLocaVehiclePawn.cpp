#include "VidaLocaVehiclePawn.h"
#include "Camera/CameraComponent.h"
#include "ChaosVehicleMovementComponent.h"
#include "Engine/GameInstance.h"
#include "GameFramework/Controller.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHUD.h"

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
	VehicleCamera->FieldOfView = BaseVehicleFov;
	VehicleCamera->bUsePawnControlRotation = false;
}

void AVidaLocaVehiclePawn::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	const FVector Velocity = GetVelocity();
	const float SpeedCmSec = Velocity.Size2D();
	SpeedKmh = SpeedCmSec * 0.036f;

	if (VehicleCamera)
	{
		const float SpeedAlpha = FMath::Clamp(SpeedKmh / 180.0f, 0.0f, 1.0f);
		const float TargetFov = FMath::Lerp(BaseVehicleFov, MaxVehicleFov, SpeedAlpha);
		VehicleCamera->SetFieldOfView(FMath::FInterpTo(VehicleCamera->FieldOfView, TargetFov, DeltaSeconds, 6.0f));
	}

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

	UE_LOG(LogTemp, Log, TEXT("[VidaLocaVehiclePawn] Police siren %s on %s"), bSirenActive ? TEXT("ON") : TEXT("OFF"), *GetName());

	if (UWorld* World = GetWorld())
	{
		if (UGameInstance* GI = GetGameInstance())
		{
			if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
			{
				const FLinearColor PulseColor = bSirenActive
					? FLinearColor(0.12f, 0.45f, 1.0f, 0.16f)
					: FLinearColor(0.85f, 0.90f, 1.0f, 0.06f);
				Fx->ApplyCameraPunch(World, bSirenActive ? 0.35f : -0.15f, 0.0f, PulseColor, 0.14f);
			}
		}

		if (APlayerController* PC = Cast<APlayerController>(GetController()))
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->PushNarrativeFeed(bSirenActive ? TEXT("Sirena policial ACTIVADA.") : TEXT("Sirena policial DESACTIVADA."));
			}
		}
	}
}

bool AVidaLocaVehiclePawn::EnterVehicle(AVidaLocaCharacter* Driver)
{
	if (!Driver || Driver->IsRemoteProxy() || CurrentDriver.IsValid())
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

	FVector SafeExitLoc = GetActorTransform().TransformPosition(ExitOffset);
	if (UWorld* World = GetWorld())
	{
		static const FVector CandidateOffsets[] = {
			FVector(0.0f, -210.0f, 95.0f),
			FVector(0.0f, 210.0f, 95.0f),
			FVector(-260.0f, 0.0f, 110.0f),
			FVector(0.0f, 0.0f, 220.0f),
		};
		FCollisionQueryParams Params(SCENE_QUERY_STAT(VidaLocaVehExit), false, this);
		Params.AddIgnoredActor(Driver);
		for (const FVector& Off : CandidateOffsets)
		{
			const FVector TestLoc = GetActorTransform().TransformPosition(Off);
			FHitResult Hit;
			if (!World->LineTraceSingleByChannel(Hit, GetActorLocation() + FVector(0, 0, 80), TestLoc, ECC_Visibility, Params))
			{
				SafeExitLoc = TestLoc;
				break;
			}
		}

		// Ground-clamp exit position so the player can never spawn underground.
		FHitResult GroundHit;
		if (World->LineTraceSingleByChannel(GroundHit, SafeExitLoc + FVector(0.0f, 0.0f, 120.0f), SafeExitLoc - FVector(0.0f, 0.0f, 350.0f), ECC_Visibility, Params))
		{
			SafeExitLoc.Z = FMath::Max(SafeExitLoc.Z, GroundHit.ImpactPoint.Z + 96.0f);
		}
	}
	Driver->DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
	Driver->SetActorLocationAndRotation(SafeExitLoc, FRotator(0.0f, GetActorRotation().Yaw, 0.0f), false, nullptr, ETeleportType::TeleportPhysics);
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
