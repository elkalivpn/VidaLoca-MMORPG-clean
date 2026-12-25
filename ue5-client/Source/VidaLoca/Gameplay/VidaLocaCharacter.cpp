#include "VidaLocaCharacter.h"
#include "AI/VidaLocaNpcCharacter.h"
#include "AI/VidaLocaUrbanDirector.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/GameInstance.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaPlayerController.h"
#include "Gameplay/VidaLocaPoiActor.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "NiagaraFunctionLibrary.h"
#include "UI/VidaLocaHUD.h"
#include "UObject/ConstructorHelpers.h"
#include "WheeledVehiclePawn.h"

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
	CameraBoom->bDoCollisionTest = true;
	CameraBoom->bUsePawnControlRotation = true;
	CameraBoom->bEnableCameraLag = true;
	CameraBoom->CameraLagSpeed = 12.0f;

	FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
	FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
	FollowCamera->FieldOfView = BaseFov;
	FollowCamera->bUsePawnControlRotation = false;

	if (USkeletalMeshComponent* CharMesh = GetMesh())
	{
		CharMesh->SetRelativeLocation(FVector(0.0f, 0.0f, -90.0f));
		CharMesh->SetRelativeRotation(FRotator(0.0f, -90.0f, 0.0f));

		static ConstructorHelpers::FObjectFinder<USkeletalMesh> MannyMesh(TEXT("/Game/Characters/Mannequins/Meshes/SKM_Manny.SKM_Manny"));
		if (MannyMesh.Succeeded())
		{
			CharMesh->SetSkeletalMeshAsset(MannyMesh.Object);
		}
		else
		{
			static ConstructorHelpers::FObjectFinder<USkeletalMesh> QuinnMesh(TEXT("/Game/Characters/Mannequins/Meshes/SKM_Quinn.SKM_Quinn"));
			if (QuinnMesh.Succeeded())
			{
				CharMesh->SetSkeletalMeshAsset(QuinnMesh.Object);
			}
		}

		static ConstructorHelpers::FClassFinder<UAnimInstance> MannyAnim(TEXT("/Game/Characters/Mannequins/Animations/ABP_Manny"));
		if (MannyAnim.Succeeded())
		{
			CharMesh->SetAnimInstanceClass(MannyAnim.Class);
		}
	}

	EquippedWeaponMesh = CreateDefaultSubobject<USkeletalMeshComponent>(TEXT("EquippedWeaponMesh"));
	EquippedWeaponMesh->SetupAttachment(GetMesh(), TEXT("hand_r"));
	EquippedWeaponMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	EquippedWeaponMesh->SetRelativeLocation(FVector(6.0f, 2.0f, -1.0f));
	EquippedWeaponMesh->SetRelativeRotation(FRotator(0.0f, 90.0f, 0.0f));
	static ConstructorHelpers::FObjectFinder<USkeletalMesh> Ar4Mesh(TEXT("/Game/FPS_Weapon_Bundle/Weapons/Meshes/AR4/SK_AR4.SK_AR4"));
	if (Ar4Mesh.Succeeded())
	{
		EquippedWeaponMesh->SetSkeletalMeshAsset(Ar4Mesh.Object);
	}
	else
	{
		EquippedWeaponMesh->SetVisibility(false);
	}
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
	const float TargetFov = bIsAiming ? 68.0f : (bIsSprinting && GetVelocity().Size2D() > 150.0f ? SprintFov : BaseFov);
	CameraBoom->TargetArmLength = FMath::FInterpTo(CameraBoom->TargetArmLength, TargetArm, DeltaSeconds, 12.0f);
	CameraBoom->SocketOffset = FMath::VInterpTo(CameraBoom->SocketOffset, TargetOffset, DeltaSeconds, 12.0f);
	if (FollowCamera)
	{
		FollowCamera->SetFieldOfView(FMath::FInterpTo(FollowCamera->FieldOfView, TargetFov, DeltaSeconds, 10.0f));
	}

	if (IsLocallyControlled() && !IsDrivingAnyVehicle())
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

void AVidaLocaCharacter::HandleMoveInput(const FVector2D& MoveAxis)
{
	if (!Controller || ActiveCasinoStation.IsValid() || MoveAxis.IsNearlyZero())
	{
		return;
	}

	const FRotator YawRot(0.0f, Controller->GetControlRotation().Yaw, 0.0f);
	const FVector ForwardDir = FRotationMatrix(YawRot).GetUnitAxis(EAxis::X);
	const FVector RightDir = FRotationMatrix(YawRot).GetUnitAxis(EAxis::Y);

	AddMovementInput(ForwardDir, MoveAxis.Y);
	AddMovementInput(RightDir, MoveAxis.X);
}

void AVidaLocaCharacter::HandleLookInput(const FVector2D& LookAxis)
{
	if (ActiveCasinoStation.IsValid())
	{
		return;
	}
	const float Sens = FMath::Clamp(LookSensitivity, 0.25f, 3.0f);
	AddControllerYawInput(LookAxis.X * Sens);
	AddControllerPitchInput(-LookAxis.Y * Sens);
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

void AVidaLocaCharacter::EquipGlock19()
{
	bIsReloading = false;
	EquippedWeaponName = TEXT("Glock 19 Táctica");
	EquippedWeaponType = TEXT("PISTOL");
	WeaponDamage = 24;
	WeaponCooldownSec = 0.22f;
	MaxAmmo = 15;
	CurrentAmmo = MaxAmmo;
	SyncBackendWeaponByKeyword(TEXT("Glock"));
}

void AVidaLocaCharacter::EquipDesertEagle()
{
	bIsReloading = false;
	EquippedWeaponName = TEXT("Desert Eagle Baño Oro");
	EquippedWeaponType = TEXT("MAGNUM");
	WeaponDamage = 48;
	WeaponCooldownSec = 0.45f;
	MaxAmmo = 7;
	CurrentAmmo = MaxAmmo;
	SyncBackendWeaponByKeyword(TEXT("Desert"));
}

void AVidaLocaCharacter::SyncBackendWeaponByKeyword(const FString& Keyword)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			for (const FVidaLocaWeaponLoadout& Weapon : Api->GetCachedProfile().Weapons)
			{
				if (Weapon.Name.Contains(Keyword, ESearchCase::IgnoreCase) && !Weapon.WeaponId.IsEmpty())
				{
					Api->EquipWeapon(Weapon.WeaponId);
					return;
				}
			}
		}
	}
}

void AVidaLocaCharacter::ReloadEquippedWeapon()
{
	if (bIsRemoteProxy || bIsReloading || CurrentAmmo >= MaxAmmo)
	{
		return;
	}

	bIsReloading = true;
	ReloadCompletesSec = FPlatformTime::Seconds() + 1.1;
	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->PushNarrativeFeed(FString::Printf(TEXT("Recargando %s..."), *EquippedWeaponName));
		}
	}
}

void AVidaLocaCharacter::FireEquippedWeapon()
{
	if (bIsRemoteProxy || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid())
	{
		return;
	}

	const double Now = FPlatformTime::Seconds();
	if (bIsReloading)
	{
		if (Now < ReloadCompletesSec)
		{
			return;
		}
		bIsReloading = false;
		CurrentAmmo = MaxAmmo;
	}

	if (CurrentAmmo <= 0)
	{
		ReloadEquippedWeapon();
		return;
	}

	if (Now - LastFireTimeSec < static_cast<double>(WeaponCooldownSec))
	{
		return;
	}
	LastFireTimeSec = Now;
	CurrentAmmo = FMath::Max(0, CurrentAmmo - 1);

	const FVector MuzzleLoc = (GetMesh() && GetMesh()->DoesSocketExist(WeaponSocketName))
		? GetMesh()->GetSocketLocation(WeaponSocketName)
		: GetActorLocation() + GetActorForwardVector() * 65.0f + FVector(0.0f, 0.0f, 45.0f);

	const FVector TraceStart = FollowCamera ? FollowCamera->GetComponentLocation() : MuzzleLoc;
	const FVector AimDir = FollowCamera ? FollowCamera->GetForwardVector() : GetActorForwardVector();
	const FVector TraceEnd = TraceStart + AimDir * 8500.0f;

	if (MuzzleFlashVfx)
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(GetWorld(), MuzzleFlashVfx, MuzzleLoc, AimDir.Rotation());
	}

	FHitResult Hit;
	FCollisionQueryParams QueryParams(SCENE_QUERY_STAT(VidaLocaBallistics), false, this);
	if (DrivingVehicle.IsValid())
	{
		QueryParams.AddIgnoredActor(DrivingVehicle.Get());
	}

	const bool bHit = GetWorld() && GetWorld()->LineTraceSingleByChannel(Hit, TraceStart, TraceEnd, ECC_Visibility, QueryParams);

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
		{
			Rt->SendCombatFire(MuzzleLoc, AimDir, EquippedWeaponType);

			if (bHit)
			{
				if (AVidaLocaCharacter* TargetChar = Cast<AVidaLocaCharacter>(Hit.GetActor()))
				{
					if (TargetChar->IsRemoteProxy())
					{
						Rt->SendCombatPvpHit(TargetChar->GetRemotePlayerId(), TEXT("SHOT"), EquippedWeaponType);
						if (BloodImpactVfx)
						{
							UNiagaraFunctionLibrary::SpawnSystemAtLocation(GetWorld(), BloodImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
						}
						if (APlayerController* PC = Cast<APlayerController>(GetController()))
						{
							if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
							{
								HUD->ShowHitMarker();
							}
						}
					}
				}
				else if (AVidaLocaNpcCharacter* TargetNpc = Cast<AVidaLocaNpcCharacter>(Hit.GetActor()))
				{
					TargetNpc->ApplyLocalDamage(static_cast<float>(WeaponDamage), this);
					if (BloodImpactVfx)
					{
						UNiagaraFunctionLibrary::SpawnSystemAtLocation(GetWorld(), BloodImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
					}
					if (APlayerController* PC = Cast<APlayerController>(GetController()))
					{
						if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
						{
							HUD->ShowHitMarker();
						}
					}
				}
				else if (SurfaceImpactVfx)
				{
					UNiagaraFunctionLibrary::SpawnSystemAtLocation(GetWorld(), SurfaceImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
				}
			}
		}

		if (UWorld* World = GetWorld())
		{
			for (TActorIterator<AVidaLocaUrbanDirector> It(World); It; ++It)
			{
				It->NotifyGunshot(MuzzleLoc, this);
				break;
			}
		}

		if (bHit && Hit.GetActor() && Hit.GetActor()->ActorHasTag(TEXT("StreetTarget")))
		{
			if (Now - LastPveCombatApiSec >= 1.5)
			{
				LastPveCombatApiSec = Now;
				if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
				{
					Api->ExecuteStreetCombat(TEXT("THUG"), EquippedWeaponName);
				}
			}
		}
	}

	AddControllerPitchInput(EquippedWeaponType == TEXT("MAGNUM") ? -1.4f : -0.55f);
}

void AVidaLocaCharacter::ExitCasinoStation()
{
	if (AVidaLocaCasinoStation* Station = ActiveCasinoStation.Get())
	{
		Station->StandUp(this);
	}
}

void AVidaLocaCharacter::TryInteractOrEnterVehicle()
{
	if (ActiveCasinoStation.IsValid())
	{
		ExitCasinoStation();
		return;
	}

	if (AVidaLocaCasinoStation* Station = NearbyCasinoStation.Get())
	{
		Station->Interact(this);
		return;
	}

	if (AVidaLocaVehiclePawn* Vehicle = FindNearestEnterableVehicle(360.0f))
	{
		Vehicle->EnterVehicle(this);
		return;
	}

	if (AWheeledVehiclePawn* ChaosVeh = FindNearestChaosVehicle(380.0f))
	{
		if (AVidaLocaPlayerController* PC = Cast<AVidaLocaPlayerController>(GetController()))
		{
			PC->EnterGenericChaosVehicle(this, ChaosVeh);
			return;
		}
	}

	if (AVidaLocaPoiActor* Poi = NearbyPoi.Get())
	{
		Poi->TriggerPoiInteraction(this);
	}
}

FString AVidaLocaCharacter::GetInteractionPrompt() const
{
	if (ActiveCasinoStation.IsValid())
	{
		return TEXT("[Esc / E] Levantarse y caminar");
	}
	if (AVidaLocaCasinoStation* Station = NearbyCasinoStation.Get())
	{
		return Station->GetPromptText();
	}
	if (AVidaLocaVehiclePawn* Vehicle = FindNearestEnterableVehicle(360.0f))
	{
		return FString::Printf(TEXT("[E / F] Conducir %s"), *Vehicle->VehicleClass);
	}
	if (FindNearestChaosVehicle(380.0f))
	{
		return TEXT("[E / F] Conducir vehiculo");
	}
	if (AVidaLocaPoiActor* Poi = NearbyPoi.Get())
	{
		return FString::Printf(TEXT("[E] %s"), *Poi->DisplayLabel);
	}
	return TEXT("");
}

AWheeledVehiclePawn* AVidaLocaCharacter::FindNearestChaosVehicle(float MaxDistanceCm) const
{
	UWorld* World = GetWorld();
	if (!World)
	{
		return nullptr;
	}

	AWheeledVehiclePawn* Closest = nullptr;
	float BestDistSq = MaxDistanceCm * MaxDistanceCm;
	const FVector MyLoc = GetActorLocation();

	for (TActorIterator<AWheeledVehiclePawn> It(World); It; ++It)
	{
		AWheeledVehiclePawn* Candidate = *It;
		if (!IsValid(Candidate) || Candidate->IsA(AVidaLocaVehiclePawn::StaticClass()))
		{
			continue;
		}
		if (Candidate->GetController())
		{
			continue;
		}
		const float DistSq = FVector::DistSquared(MyLoc, Candidate->GetActorLocation());
		if (DistSq < BestDistSq)
		{
			BestDistSq = DistSq;
			Closest = Candidate;
		}
	}

	return Closest;
}

AVidaLocaVehiclePawn* AVidaLocaCharacter::FindNearestEnterableVehicle(float MaxDistanceCm) const
{
	UWorld* World = GetWorld();
	if (!World)
	{
		return nullptr;
	}

	AVidaLocaVehiclePawn* Closest = nullptr;
	float BestDistSq = MaxDistanceCm * MaxDistanceCm;
	const FVector MyLoc = GetActorLocation();

	for (TActorIterator<AVidaLocaVehiclePawn> It(World); It; ++It)
	{
		AVidaLocaVehiclePawn* Candidate = *It;
		if (!IsValid(Candidate) || Candidate->HasDriver())
		{
			continue;
		}
		const float DistSq = FVector::DistSquared(MyLoc, Candidate->GetActorLocation());
		if (DistSq < BestDistSq)
		{
			BestDistSq = DistSq;
			Closest = Candidate;
		}
	}

	return Closest;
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
	RemoteAnim = RemoteState.Anim;
	RemoteHp = RemoteState.Hp;
	RemoteVehicleId = RemoteState.VehicleId;
	RemoteVehicleClass = RemoteState.VehicleClass;
	bRemoteIsDrifting = RemoteState.bIsDrifting;
	bHasRemoteTarget = true;
}

void AVidaLocaCharacter::SpawnRemoteShotEffects(const FVidaLocaCombatShot& Shot) const
{
	if (MuzzleFlashVfx && GetWorld())
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(GetWorld(), MuzzleFlashVfx, Shot.Origin, Shot.Direction.Rotation());
	}
}

FString AVidaLocaCharacter::ResolveCurrentAnimName() const
{
	if (IsDrivingAnyVehicle())
	{
		return TEXT("drive");
	}
	if (ActiveCasinoStation.IsValid())
	{
		return TEXT("idle");
	}
	const float Speed2D = GetVelocity().Size2D();
	if (Speed2D < 15.0f)
	{
		return TEXT("idle");
	}
	return bIsSprinting ? TEXT("run") : TEXT("walk");
}
