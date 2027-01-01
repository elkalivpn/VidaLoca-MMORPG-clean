#include "VidaLocaCharacter.h"
#include "AI/VidaLocaNpcCharacter.h"
#include "AI/VidaLocaUrbanDirector.h"
#include "Animation/AnimInstance.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/DamageEvents.h"
#include "Engine/GameInstance.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
#include "Gameplay/VidaLocaPlayerController.h"
#include "Gameplay/VidaLocaPoiActor.h"
#include "Gameplay/VidaLocaSecretDiscovery.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/PackageName.h"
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

		static ConstructorHelpers::FObjectFinder<USkeletalMesh> MannySimple(TEXT("/Game/Mannequins/Meshes/SKM_Manny_Simple.SKM_Manny_Simple"));
		if (MannySimple.Succeeded())
		{
			CharMesh->SetSkeletalMeshAsset(MannySimple.Object);
		}
		else
		{
			static ConstructorHelpers::FObjectFinder<USkeletalMesh> QuinnSimple(TEXT("/Game/Mannequins/Meshes/SKM_Quinn_Simple.SKM_Quinn_Simple"));
			if (QuinnSimple.Succeeded())
			{
				CharMesh->SetSkeletalMeshAsset(QuinnSimple.Object);
			}
		}
	}

	EquippedWeaponMesh = CreateDefaultSubobject<USkeletalMeshComponent>(TEXT("EquippedWeaponMesh"));
	if (GetMesh())
	{
		EquippedWeaponMesh->SetupAttachment(GetMesh(), TEXT("hand_r"));
	}
	else
	{
		EquippedWeaponMesh->SetupAttachment(RootComponent);
	}
	EquippedWeaponMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	EquippedWeaponMesh->SetRelativeLocation(BaseWeaponRelLoc);
	EquippedWeaponMesh->SetRelativeRotation(BaseWeaponRelRot);
	static ConstructorHelpers::FObjectFinder<USkeletalMesh> Ar4Mesh(TEXT("/Game/FPS_Weapon_Bundle/Weapons/Meshes/AR4/SK_AR4.SK_AR4"));
	if (Ar4Mesh.Succeeded())
	{
		EquippedWeaponMesh->SetSkeletalMeshAsset(Ar4Mesh.Object);
	}
	else
	{
		EquippedWeaponMesh->SetVisibility(false);
	}

	InitArsenalDefaults();
}

void AVidaLocaCharacter::InitArsenalDefaults()
{
	Arsenal = FVidaLocaWeaponSpec::BuildDefaultArsenal();
	MagAmmoPerSlot.SetNum(Arsenal.Num());
	ReserveAmmoPerSlot.SetNum(Arsenal.Num());
	for (int32 i = 0; i < Arsenal.Num(); ++i)
	{
		MagAmmoPerSlot[i] = Arsenal[i].MagSize;
		ReserveAmmoPerSlot[i] = Arsenal[i].MaxReserveAmmo;
	}
	EquipWeaponSlot(1);
}

void AVidaLocaCharacter::ResolveBestAnimBlueprint()
{
	USkeletalMeshComponent* CharMesh = GetMesh();
	if (!CharMesh || CharMesh->GetAnimClass() != nullptr)
	{
		return;
	}

	// Never mutate CDO or trigger package loads without a valid world context.
	if (HasAnyFlags(RF_ClassDefaultObject) || !GetWorld())
	{
		return;
	}

	static const TCHAR* AnimBpCandidates[] = {
		TEXT("/Game/Characters/Mannequins/Animations/ABP_Manny.ABP_Manny_C"),
		TEXT("/Game/Mannequins/Animations/ABP_Manny.ABP_Manny_C"),
		TEXT("/Game/Mannequins/Animations/ABP_Quinn.ABP_Quinn_C"),
		TEXT("/Game/ThirdPerson/Characters/Mannequins/Animations/ABP_Manny.ABP_Manny_C"),
		TEXT("/Game/AnimStarterPack/UE4ASP_HeroTPP_AnimBlueprint.UE4ASP_HeroTPP_AnimBlueprint_C"),
	};

	for (const TCHAR* CandidatePath : AnimBpCandidates)
	{
		const FString PackagePath = FPackageName::ObjectPathToPackageName(FString(CandidatePath));
		if (!FPackageName::DoesPackageExist(PackagePath))
		{
			continue;
		}
		if (UClass* LoadedAnimClass = LoadClass<UAnimInstance>(nullptr, CandidatePath))
		{
			CharMesh->SetAnimationMode(EAnimationMode::AnimationBlueprint);
			CharMesh->SetAnimInstanceClass(LoadedAnimClass);
			UE_LOG(LogTemp, Log, TEXT("[VidaLocaCharacter] Assigned AnimBlueprint: %s"), *LoadedAnimClass->GetPathName());
			return;
		}
	}

	UE_LOG(LogTemp, Warning, TEXT("[VidaLocaCharacter] No candidate AnimBlueprint found; character remains in current animation mode."));
}

void AVidaLocaCharacter::BeginPlay()
{
	Super::BeginPlay();
	if (Arsenal.Num() == 0)
	{
		InitArsenalDefaults();
	}
	ResolveBestAnimBlueprint();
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

	const double Now = FPlatformTime::Seconds();

	// Smooth camera interpolation (GTA VI shoulder + sprint FOV + recoil kick recovery)
	PendingRecoilFovKick = FMath::FInterpTo(PendingRecoilFovKick, 0.0f, DeltaSeconds, 14.0f);
	PendingWeaponKickDeg = FMath::FInterpTo(PendingWeaponKickDeg, 0.0f, DeltaSeconds, 16.0f);

	const float TargetArm = bIsAiming ? AimArmLength : DefaultArmLength;
	const FVector TargetOffset = bIsAiming ? AimSocketOffset : DefaultSocketOffset;
	const float BaseTargetFov = bIsAiming ? 68.0f : (bIsSprinting && GetVelocity().Size2D() > 150.0f ? SprintFov : BaseFov);
	const float TargetFov = FMath::Clamp(BaseTargetFov + PendingRecoilFovKick, 58.0f, 102.0f);
	if (CameraBoom)
	{
		CameraBoom->TargetArmLength = FMath::FInterpTo(CameraBoom->TargetArmLength, TargetArm, DeltaSeconds, 12.0f);
		CameraBoom->SocketOffset = FMath::VInterpTo(CameraBoom->SocketOffset, TargetOffset, DeltaSeconds, 12.0f);
	}
	if (FollowCamera)
	{
		FollowCamera->SetFieldOfView(FMath::FInterpTo(FollowCamera->FieldOfView, TargetFov, DeltaSeconds, 11.0f));
	}
	if (EquippedWeaponMesh && EquippedWeaponMesh->IsVisible())
	{
		const FVector KickOffset(-PendingWeaponKickDeg * 0.65f, 0.0f, PendingWeaponKickDeg * 0.18f);
		const FRotator KickRot(PendingWeaponKickDeg * 1.15f, 0.0f, 0.0f);
		EquippedWeaponMesh->SetRelativeLocationAndRotation(BaseWeaponRelLoc + KickOffset, BaseWeaponRelRot + KickRot);
	}

	// Stamina regeneration & sprinting drain
	if (bIsSprinting && GetVelocity().Size2D() > 220.0f)
	{
		Stamina = FMath::Max(0.0f, Stamina - DeltaSeconds * 9.0f);
		if (Stamina <= 1.0f)
		{
			SetSprinting(false);
		}
	}
	else if (!bIsBlocking)
	{
		Stamina = FMath::Min(MaxStamina, Stamina + DeltaSeconds * 18.0f);
	}

	// Recover gun bloom back toward weapon base spread
	if (Arsenal.IsValidIndex(ActiveWeaponIndex))
	{
		const float TargetSpread = Arsenal[ActiveWeaponIndex].BaseSpreadDeg;
		const float RecoverRate = 2.6f + (ActiveStability * 0.03f);
		CurrentBloomDeg = FMath::FInterpTo(CurrentBloomDeg, TargetSpread, DeltaSeconds, RecoverRate);
	}

	// Complete timed reload if finished
	if (bIsReloading && Now >= ReloadCompletesSec)
	{
		bIsReloading = false;
		if (Arsenal.IsValidIndex(ActiveWeaponIndex))
		{
			const int32 Needed = FMath::Max(0, Arsenal[ActiveWeaponIndex].MagSize - CurrentAmmo);
			const int32 Loaded = FMath::Clamp(Needed, 0, CurrentReserveAmmo);
			CurrentAmmo += Loaded;
			CurrentReserveAmmo -= Loaded;
			if (MagAmmoPerSlot.IsValidIndex(ActiveWeaponIndex))
			{
				MagAmmoPerSlot[ActiveWeaponIndex] = CurrentAmmo;
			}
			if (ReserveAmmoPerSlot.IsValidIndex(ActiveWeaponIndex))
			{
				ReserveAmmoPerSlot[ActiveWeaponIndex] = CurrentReserveAmmo;
			}
		}
	}

	if (IsLocallyControlled())
	{
		if (Now >= NextFogRevealSec)
		{
			NextFogRevealSec = Now + 0.45;
			if (UGameInstance* GI = GetGameInstance())
			{
				if (UVidaLocaExplorationSubsystem* Expl = GI->GetSubsystem<UVidaLocaExplorationSubsystem>())
				{
					const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);
					Expl->RevealAroundLocation(LevelName, GetActorLocation(), 750.0f);
				}
			}
		}

		if (!IsDrivingAnyVehicle())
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
	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->bOrientRotationToMovement = !bEnable;
	}
}

void AVidaLocaCharacter::SetSprinting(bool bEnable)
{
	bIsSprinting = bEnable && Stamina > 5.0f && !bIsBlocking;
	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->MaxWalkSpeed = bIsSprinting ? SprintSpeed : (bIsBlocking ? WalkSpeed * 0.55f : WalkSpeed);
	}
}

void AVidaLocaCharacter::EquipWeaponSlot(int32 SlotIndex)
{
	if (!Arsenal.IsValidIndex(SlotIndex))
	{
		return;
	}

	const FVidaLocaWeaponSpec& Spec = Arsenal[SlotIndex];
	if (!Spec.bUnlocked)
	{
		if (APlayerController* PC = Cast<APlayerController>(GetController()))
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->PushNarrativeFeed(FString::Printf(TEXT("%s bloqueada — encuentra el secreto oculto."), *Spec.DisplayName), true);
			}
		}
		return;
	}

	// Persist current mag/reserve before switching
	if (MagAmmoPerSlot.IsValidIndex(ActiveWeaponIndex))
	{
		MagAmmoPerSlot[ActiveWeaponIndex] = CurrentAmmo;
	}
	if (ReserveAmmoPerSlot.IsValidIndex(ActiveWeaponIndex))
	{
		ReserveAmmoPerSlot[ActiveWeaponIndex] = CurrentReserveAmmo;
	}

	bIsReloading = false;
	ActiveWeaponIndex = SlotIndex;
	EquippedWeaponName = Spec.DisplayName;
	EquippedWeaponType = Spec.GetCategoryTypeCode();
	WeaponDamage = FMath::RoundToInt(Spec.BaseDamage);
	WeaponCooldownSec = Spec.FireCooldownSec;
	MaxAmmo = Spec.MagSize;
	CurrentAmmo = MagAmmoPerSlot.IsValidIndex(SlotIndex) ? MagAmmoPerSlot[SlotIndex] : Spec.MagSize;
	CurrentReserveAmmo = ReserveAmmoPerSlot.IsValidIndex(SlotIndex) ? ReserveAmmoPerSlot[SlotIndex] : Spec.MaxReserveAmmo;
	ActiveStability = Spec.Stability;
	ActiveHandling = Spec.Handling;
	CurrentBloomDeg = Spec.BaseSpreadDeg;

	if (EquippedWeaponMesh)
	{
		EquippedWeaponMesh->SetVisibility(Spec.Category != EVidaLocaWeaponCategory::Unarmed);
	}

	if (!Spec.BackendKeyword.IsEmpty())
	{
		SyncBackendWeaponByKeyword(Spec.BackendKeyword);
	}
}

void AVidaLocaCharacter::EquipGlock19()
{
	EquipWeaponSlot(1);
}

void AVidaLocaCharacter::EquipDesertEagle()
{
	EquipWeaponSlot(2);
}

void AVidaLocaCharacter::UnlockLegendaryWeapon(const FString& DisplayName, float DamageBonus)
{
	for (int32 i = 0; i < Arsenal.Num(); ++i)
	{
		if (Arsenal[i].bIsLegendary)
		{
			Arsenal[i].bUnlocked = true;
			if (!DisplayName.IsEmpty())
			{
				Arsenal[i].DisplayName = DisplayName;
			}
			Arsenal[i].BaseDamage += DamageBonus;
			if (MagAmmoPerSlot.IsValidIndex(i))
			{
				MagAmmoPerSlot[i] = Arsenal[i].MagSize;
			}
			if (ReserveAmmoPerSlot.IsValidIndex(i))
			{
				ReserveAmmoPerSlot[i] = Arsenal[i].MaxReserveAmmo;
			}
			EquipWeaponSlot(i);
			return;
		}
	}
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
	if (bIsRemoteProxy || bIsReloading || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid() || !Arsenal.IsValidIndex(ActiveWeaponIndex))
	{
		return;
	}
	const FVidaLocaWeaponSpec& Spec = Arsenal[ActiveWeaponIndex];
	if (Spec.Category == EVidaLocaWeaponCategory::Unarmed || CurrentAmmo >= Spec.MagSize || CurrentReserveAmmo <= 0)
	{
		return;
	}

	bIsReloading = true;
	const float HandlingFactor = 1.0f - FMath::Clamp(ActiveHandling * 0.0028f + WeaponSkillMastery * 0.0018f, 0.0f, 0.42f);
	ReloadCompletesSec = FPlatformTime::Seconds() + static_cast<double>(Spec.ReloadDurationSec * HandlingFactor);

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
		{
			Fx->PlayReload(GetWorld(), GetActorLocation());
		}
	}

	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->PushNarrativeFeed(FString::Printf(TEXT("Recargando %s..."), *EquippedWeaponName));
		}
	}
}

void AVidaLocaCharacter::PerformMeleeLight()
{
	if (bIsRemoteProxy || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid())
	{
		return;
	}
	const double Now = FPlatformTime::Seconds();
	if (Now - LastMeleeTimeSec < 0.34 || Stamina < 10.0f)
	{
		return;
	}

	// Melee cancels an in-progress reload so combat never feels sluggish or locked.
	bIsReloading = false;

	if (Now - LastMeleeTimeSec > 1.35)
	{
		MeleeComboStep = 0;
	}
	else
	{
		MeleeComboStep = (MeleeComboStep + 1) % 3;
	}
	LastMeleeTimeSec = Now;
	Stamina = FMath::Max(0.0f, Stamina - 10.0f);

	static const float ComboDamages[] = { 18.0f, 24.0f, 34.0f };
	static const float ComboKnockback[] = { 210.0f, 280.0f, 410.0f };
	static const TCHAR* ComboNames[] = { TEXT("Jab"), TEXT("Cross"), TEXT("Uppercut") };

	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		if (MoveComp->IsMovingOnGround())
		{
			LaunchCharacter(GetActorForwardVector().GetSafeNormal2D() * 165.0f, false, false);
		}
	}
	PendingRecoilFovKick = FMath::Max(PendingRecoilFovKick, 1.1f);

	ExecuteMeleeSweep(
		ComboDamages[MeleeComboStep],
		145.0f,
		ComboKnockback[MeleeComboStep],
		MeleeComboStep == 2 ? 220.0f : 70.0f,
		false,
		ComboNames[MeleeComboStep]);
}

void AVidaLocaCharacter::PerformMeleeHeavyKick()
{
	if (bIsRemoteProxy || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid())
	{
		return;
	}
	const double Now = FPlatformTime::Seconds();
	if (Now - LastMeleeTimeSec < 0.58 || Stamina < 22.0f)
	{
		return;
	}
	bIsReloading = false;
	LastMeleeTimeSec = Now;
	MeleeComboStep = 0;
	Stamina = FMath::Max(0.0f, Stamina - 22.0f);

	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		if (MoveComp->IsMovingOnGround())
		{
			LaunchCharacter(GetActorForwardVector().GetSafeNormal2D() * 260.0f, false, false);
		}
	}
	PendingRecoilFovKick = FMath::Max(PendingRecoilFovKick, 2.4f);

	ExecuteMeleeSweep(42.0f, 175.0f, 520.0f, 240.0f, true, TEXT("Patada Giratoria"));
}

void AVidaLocaCharacter::PerformDodgeOrBlock(bool bEnable)
{
	if (bIsRemoteProxy || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid())
	{
		return;
	}
	bIsBlocking = bEnable;
	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->MaxWalkSpeed = bEnable ? WalkSpeed * 0.55f : (bIsSprinting ? SprintSpeed : WalkSpeed);
	}

	if (bEnable && Stamina >= 16.0f && FPlatformTime::Seconds() >= DodgeCooldownEndSec)
	{
		Stamina = FMath::Max(0.0f, Stamina - 16.0f);
		DodgeCooldownEndSec = FPlatformTime::Seconds() + 0.75;
		FVector MoveDir = GetLastMovementInputVector().GetSafeNormal2D();
		if (MoveDir.IsNearlyZero())
		{
			MoveDir = -GetActorForwardVector().GetSafeNormal2D();
		}
		const FVector DodgeImpulse = MoveDir * 480.0f + FVector(0.0f, 0.0f, 115.0f);
		LaunchCharacter(DodgeImpulse, false, false);
	}
}

float AVidaLocaCharacter::TakeDamage(
	float DamageAmount,
	FDamageEvent const& DamageEvent,
	AController* EventInstigator,
	AActor* DamageCauser)
{
	const float Actual = Super::TakeDamage(DamageAmount, DamageEvent, EventInstigator, DamageCauser);
	if (Actual <= 0.0f || bIsRemoteProxy)
	{
		return 0.0f;
	}

	const float FinalDmg = bIsBlocking ? (Actual * 0.35f) : Actual;
	PlayerHealth = FMath::Max(0.0f, PlayerHealth - FinalDmg);

	if (UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr)
	{
		if (bIsBlocking)
		{
			Fx->ApplyCameraPunch(GetWorld(), -0.6f, 0.0f, FLinearColor(0.28f, 0.72f, 1.0f, 0.22f), 0.14f);
		}
		else
		{
			Fx->PlayBloodHit(GetWorld(), GetActorLocation());
			Fx->ApplyCameraPunch(GetWorld(), -1.6f, FMath::FRandRange(-1.0f, 1.0f), FLinearColor(0.92f, 0.10f, 0.14f, 0.28f), 0.18f);
		}
	}

	if (PlayerHealth <= 0.0f)
	{
		PlayerHealth = MaxPlayerHealth;
		if (APlayerController* PC = Cast<APlayerController>(GetController()))
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->PushNarrativeFeed(TEXT("Has caido en combate — reanimado en el distrito."), true);
			}
		}
	}
	return FinalDmg;
}

void AVidaLocaCharacter::ExecuteMeleeSweep(float Damage, float RangeCm, float KnockbackSpeed, float UpLift, bool bHeavyKick, const FString& MoveLabel)
{
	UWorld* World = GetWorld();
	if (!World)
	{
		return;
	}

	const FVector Start = GetActorLocation() + FVector(0.0f, 0.0f, 25.0f);
	const FVector Forward = GetActorForwardVector();
	const FVector End = Start + Forward * RangeCm;

	UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr;
	if (Fx)
	{
		Fx->PlayMeleeSwing(World, Start);
	}

	TArray<FHitResult> Hits;
	FCollisionQueryParams Params(SCENE_QUERY_STAT(VidaLocaMelee), false, this);
	const bool bAnyHit = World->SweepMultiByChannel(
		Hits,
		Start,
		End,
		FQuat::Identity,
		ECC_Pawn,
		FCollisionShape::MakeSphere(58.0f),
		Params);

	bool bHitTarget = false;
	const FVector Impulse = Forward * KnockbackSpeed + FVector(0.0f, 0.0f, UpLift);

	if (bAnyHit)
	{
		for (const FHitResult& Hit : Hits)
		{
			if (AVidaLocaNpcCharacter* Npc = Cast<AVidaLocaNpcCharacter>(Hit.GetActor()))
			{
				Npc->ApplyMeleeHit(Damage, Impulse, this);
				bHitTarget = true;
				WeaponSkillMastery = FMath::Min(100.0f, WeaponSkillMastery + 0.6f);
				if (BloodImpactVfx)
				{
					UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, BloodImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
				}
				if (Fx)
				{
					Fx->PlayMeleeImpact(World, Hit.ImpactPoint, bHeavyKick);
					Fx->PlayBloodHit(World, Hit.ImpactPoint);
				}
				break;
			}
			else if (AVidaLocaCharacter* Remote = Cast<AVidaLocaCharacter>(Hit.GetActor()))
			{
				if (Remote->IsRemoteProxy())
				{
					if (UVidaLocaRealtimeSubsystem* Rt = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaRealtimeSubsystem>() : nullptr)
					{
						Rt->SendCombatPvpHit(Remote->GetRemotePlayerId(), TEXT("MELEE"), bHeavyKick ? TEXT("KICK") : TEXT("PUNCH"));
					}
					bHitTarget = true;
					if (Fx)
					{
						Fx->PlayMeleeImpact(World, Hit.ImpactPoint, bHeavyKick);
					}
					break;
				}
			}
		}
	}

	if (bHitTarget)
	{
		if (APlayerController* PC = Cast<APlayerController>(GetController()))
		{
			if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
			{
				HUD->ShowHitMarker();
				HUD->PushNarrativeFeed(FString::Printf(TEXT("%s impacto (-%.0f HP)"), *MoveLabel, Damage));
			}
		}
	}
}

void AVidaLocaCharacter::FireEquippedWeapon()
{
	if (bIsRemoteProxy || IsDrivingAnyVehicle() || ActiveCasinoStation.IsValid())
	{
		return;
	}
	if (!Arsenal.IsValidIndex(ActiveWeaponIndex))
	{
		return;
	}

	const FVidaLocaWeaponSpec& Spec = Arsenal[ActiveWeaponIndex];
	if (Spec.Category == EVidaLocaWeaponCategory::Unarmed)
	{
		PerformMeleeLight();
		return;
	}

	const double Now = FPlatformTime::Seconds();
	if (bIsReloading)
	{
		return;
	}
	if (CurrentAmmo <= 0)
	{
		LastFireTimeSec = Now;
		ReloadEquippedWeapon();
		return;
	}
	if (Now - LastFireTimeSec < static_cast<double>(Spec.FireCooldownSec))
	{
		return;
	}
	LastFireTimeSec = Now;
	CurrentAmmo = FMath::Max(0, CurrentAmmo - 1);
	if (MagAmmoPerSlot.IsValidIndex(ActiveWeaponIndex))
	{
		MagAmmoPerSlot[ActiveWeaponIndex] = CurrentAmmo;
	}

	FVector MuzzleLoc = GetActorLocation() + GetActorForwardVector() * 65.0f + FVector(0.0f, 0.0f, 45.0f);
	if (USkeletalMeshComponent* CharMesh = GetMesh())
	{
		if (CharMesh->DoesSocketExist(WeaponSocketName))
		{
			MuzzleLoc = CharMesh->GetSocketLocation(WeaponSocketName);
		}
		else if (CharMesh->DoesSocketExist(TEXT("hand_r")))
		{
			MuzzleLoc = CharMesh->GetSocketLocation(TEXT("hand_r")) + GetActorForwardVector() * 32.0f;
		}
	}

	const FVector TraceStart = FollowCamera ? FollowCamera->GetComponentLocation() : MuzzleLoc;
	const FVector BaseAimDir = FollowCamera ? FollowCamera->GetForwardVector() : GetActorForwardVector();

	UWorld* World = GetWorld();
	UVidaLocaEffectsSubsystem* Fx = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaEffectsSubsystem>() : nullptr;
	if (Fx)
	{
		Fx->PlayGunshot(World, MuzzleLoc, Spec.Category);
	}
	if (MuzzleFlashVfx && World)
	{
		UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, MuzzleFlashVfx, MuzzleLoc, BaseAimDir.Rotation());
	}

	// Real spread & recoil scaling from Stability & WeaponSkillMastery
	const float MasteryFactor = 1.0f - FMath::Clamp(WeaponSkillMastery * 0.0032f, 0.0f, 0.32f);
	const float StabilityFactor = 1.0f - FMath::Clamp(Spec.Stability * 0.0045f, 0.0f, 0.45f);
	const float SpreadRad = FMath::DegreesToRadians(CurrentBloomDeg * (bIsAiming ? 0.55f : 1.0f) * MasteryFactor);
	CurrentBloomDeg = FMath::Min(Spec.MaxBloomDeg, CurrentBloomDeg + Spec.BloomPerShotDeg * MasteryFactor);

	FCollisionQueryParams QueryParams(SCENE_QUERY_STAT(VidaLocaBallistics), false, this);
	if (DrivingVehicle.IsValid())
	{
		QueryParams.AddIgnoredActor(DrivingVehicle.Get());
	}
	if (DrivingChaosVehicle.IsValid())
	{
		QueryParams.AddIgnoredActor(DrivingChaosVehicle.Get());
	}

	bool bHitAny = false;
	const int32 Pellets = FMath::Max(1, Spec.PelletCount);

	if (UGameInstance* GI = GetGameInstance())
	{
		UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>();
		if (Rt)
		{
			Rt->SendCombatFire(MuzzleLoc, BaseAimDir, Spec.GetCategoryTypeCode());
		}

		for (int32 p = 0; p < Pellets; ++p)
		{
			const FVector PelletDir = FMath::VRandCone(BaseAimDir, SpreadRad);
			const FVector TraceEnd = TraceStart + PelletDir * 9000.0f;
			if (BulletTracerVfx && World)
			{
				UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, BulletTracerVfx, MuzzleLoc, PelletDir.Rotation());
			}
			FHitResult Hit;
			if (!World || !World->LineTraceSingleByChannel(Hit, TraceStart, TraceEnd, ECC_Visibility, QueryParams))
			{
				continue;
			}

			if (AVidaLocaCharacter* TargetChar = Cast<AVidaLocaCharacter>(Hit.GetActor()))
			{
				if (TargetChar->IsRemoteProxy() && Rt)
				{
					Rt->SendCombatPvpHit(TargetChar->GetRemotePlayerId(), TEXT("SHOT"), Spec.GetCategoryTypeCode());
					bHitAny = true;
					if (BloodImpactVfx) UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, BloodImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
					if (Fx) Fx->PlayBloodHit(World, Hit.ImpactPoint);
				}
			}
			else if (AVidaLocaNpcCharacter* TargetNpc = Cast<AVidaLocaNpcCharacter>(Hit.GetActor()))
			{
				const float EffectiveDmg = Spec.BaseDamage * (1.0f + Spec.ArmorPenetration * 0.25f);
				TargetNpc->ApplyLocalDamage(EffectiveDmg, this);
				bHitAny = true;
				WeaponSkillMastery = FMath::Min(100.0f, WeaponSkillMastery + 0.45f);
				if (BloodImpactVfx) UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, BloodImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
				if (Fx) Fx->PlayBloodHit(World, Hit.ImpactPoint);
			}
			else if (SurfaceImpactVfx)
			{
				UNiagaraFunctionLibrary::SpawnSystemAtLocation(World, SurfaceImpactVfx, Hit.ImpactPoint, Hit.ImpactNormal.Rotation());
			}
		}

		if (bHitAny)
		{
			if (APlayerController* PC = Cast<APlayerController>(GetController()))
			{
				if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
				{
					HUD->ShowHitMarker();
				}
			}
			if (Now - LastPveCombatApiSec >= 1.5)
			{
				LastPveCombatApiSec = Now;
				if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
				{
					Api->ExecuteStreetCombat(TEXT("THUG"), Spec.DisplayName);
				}
			}
		}
	}

	if (World)
	{
		for (TActorIterator<AVidaLocaUrbanDirector> It(World); It; ++It)
		{
			It->NotifyGunshot(MuzzleLoc, this);
			break;
		}
	}

	// Real vertical + horizontal recoil scaled by Stability & Skill Mastery
	const float PitchKick = -Spec.VerticalRecoilDeg * StabilityFactor * MasteryFactor * 1.45f;
	const float YawKick = FMath::FRandRange(-Spec.HorizontalRecoilDeg, Spec.HorizontalRecoilDeg) * StabilityFactor * MasteryFactor;
	PendingRecoilFovKick = FMath::Clamp(PendingRecoilFovKick + Spec.VerticalRecoilDeg * 1.35f, 0.0f, 3.6f);
	PendingWeaponKickDeg = FMath::Clamp(PendingWeaponKickDeg + 2.8f * (1.0f + Spec.VerticalRecoilDeg * 0.6f), 0.0f, 8.5f);
	AddControllerPitchInput(PitchKick);
	AddControllerYawInput(YawKick);
}

void AVidaLocaCharacter::ClearNearbySecret(AVidaLocaSecretDiscovery* Secret)
{
	if (NearbySecret.Get() == Secret)
	{
		NearbySecret.Reset();
	}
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
	if (AVidaLocaVehiclePawn* ActiveVeh = DrivingVehicle.Get())
	{
		ActiveVeh->ExitVehicle();
		return;
	}

	if (DrivingChaosVehicle.IsValid())
	{
		if (AVidaLocaPlayerController* PC = Cast<AVidaLocaPlayerController>(GetController()))
		{
			PC->ExitGenericChaosVehicle();
		}
		return;
	}

	if (ActiveCasinoStation.IsValid())
	{
		ExitCasinoStation();
		return;
	}

	if (AVidaLocaSecretDiscovery* Secret = NearbySecret.Get())
	{
		if (!Secret->bDiscovered)
		{
			Secret->ClaimSecret(this);
			return;
		}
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
	if (AVidaLocaSecretDiscovery* Secret = NearbySecret.Get())
	{
		if (!Secret->bDiscovered)
		{
			return Secret->GetPromptText();
		}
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
		if (!IsValid(Candidate) || Candidate->IsA(AVidaLocaVehiclePawn::StaticClass()) || Candidate->GetController())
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
	if (CameraBoom) CameraBoom->SetActive(false);
	if (FollowCamera) FollowCamera->SetActive(false);
	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->DisableMovement();
	}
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
	if (IsDrivingAnyVehicle()) return TEXT("drive");
	if (ActiveCasinoStation.IsValid()) return TEXT("idle");
	const float Speed2D = GetVelocity().Size2D();
	if (Speed2D < 15.0f) return TEXT("idle");
	return bIsSprinting ? TEXT("run") : TEXT("walk");
}
