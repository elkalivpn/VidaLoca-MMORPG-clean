#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "Gameplay/VidaLocaCombatTypes.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaCharacter.generated.h"

class USpringArmComponent;
class UCameraComponent;
class USkeletalMeshComponent;
class UNiagaraSystem;
class AWheeledVehiclePawn;
class AVidaLocaPoiActor;
class AVidaLocaVehiclePawn;
class AVidaLocaCasinoStation;
class AVidaLocaSecretDiscovery;

UCLASS()
class VIDALOCA_API AVidaLocaCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	AVidaLocaCharacter();

	virtual void Tick(float DeltaSeconds) override;
	virtual float TakeDamage(float DamageAmount, struct FDamageEvent const& DamageEvent, class AController* EventInstigator, AActor* DamageCauser) override;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Camera")
	TObjectPtr<USpringArmComponent> CameraBoom;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Camera")
	TObjectPtr<UCameraComponent> FollowCamera;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Combat")
	TObjectPtr<USkeletalMeshComponent> EquippedWeaponMesh;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Movement")
	float WalkSpeed = 240.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Movement")
	float SprintSpeed = 580.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float DefaultArmLength = 290.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float AimArmLength = 145.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float BaseFov = 82.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float SprintFov = 90.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	FVector DefaultSocketOffset = FVector(0.0f, 58.0f, 70.0f);

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	FVector AimSocketOffset = FVector(0.0f, 68.0f, 72.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float LookSensitivity = 1.0f;

	// --- Combat & Real Ballistics Metrics ---
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FName WeaponSocketName = TEXT("hand_r_weapon");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	TArray<FVidaLocaWeaponSpec> Arsenal;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 ActiveWeaponIndex = 1;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	TArray<int32> MagAmmoPerSlot;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	TArray<int32> ReserveAmmoPerSlot;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString EquippedWeaponName = TEXT("Glock 19 Tactica");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString EquippedWeaponType = TEXT("PISTOL");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 WeaponDamage = 24;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float WeaponCooldownSec = 0.20f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 MaxAmmo = 15;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 CurrentAmmo = 15;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 CurrentReserveAmmo = 90;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	float CurrentBloomDeg = 0.4f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	float WeaponSkillMastery = 12.0f; // 0..100 grows on hits

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	float ActiveStability = 82.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	float ActiveHandling = 90.0f;

	// --- Realistic Melee & Stamina ---
	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Melee")
	float Stamina = 100.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Melee")
	float MaxStamina = 100.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Melee")
	int32 MeleeComboStep = 0;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Melee")
	bool bIsBlocking = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	float PlayerHealth = 100.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float MaxPlayerHealth = 100.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|VFX")
	TObjectPtr<UNiagaraSystem> MuzzleFlashVfx;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|VFX")
	TObjectPtr<UNiagaraSystem> BulletTracerVfx;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|VFX")
	TObjectPtr<UNiagaraSystem> BloodImpactVfx;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|VFX")
	TObjectPtr<UNiagaraSystem> SurfaceImpactVfx;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsRemoteProxy = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsAiming = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsSprinting = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString RemotePlayerId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString RemoteDisplayName;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString RemoteAnim = TEXT("idle");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	int32 RemoteHp = 100;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString RemoteVehicleId;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	FString RemoteVehicleClass;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	bool bRemoteIsDrifting = false;

	// --- Input / Actions ---
	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Animation")
	void ResolveBestAnimBlueprint();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Input")
	void HandleMoveInput(const FVector2D& MoveAxis);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Input")
	void HandleLookInput(const FVector2D& LookAxis);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void SetAiming(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Movement")
	void SetSprinting(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void EquipWeaponSlot(int32 SlotIndex);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void EquipGlock19();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void EquipDesertEagle();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void UnlockLegendaryWeapon(const FString& DisplayName, float DamageBonus = 0.0f);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void FireEquippedWeapon();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void ReloadEquippedWeapon();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Melee")
	void PerformMeleeLight();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Melee")
	void PerformMeleeHeavyKick();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Melee")
	void PerformDodgeOrBlock(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Interaction")
	void TryInteractOrEnterVehicle();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Interaction")
	FString GetInteractionPrompt() const;

	void SetNearbyPoi(AVidaLocaPoiActor* Poi) { NearbyPoi = Poi; }
	AVidaLocaPoiActor* GetNearbyPoi() const { return NearbyPoi.Get(); }

	void SetNearbySecret(AVidaLocaSecretDiscovery* Secret) { NearbySecret = Secret; }
	void ClearNearbySecret(AVidaLocaSecretDiscovery* Secret);
	AVidaLocaSecretDiscovery* GetNearbySecret() const { return NearbySecret.Get(); }

	void SetDrivingVehicle(AVidaLocaVehiclePawn* Vehicle) { DrivingVehicle = Vehicle; }
	AVidaLocaVehiclePawn* GetDrivingVehicle() const { return DrivingVehicle.Get(); }

	void SetDrivingChaosVehicle(AWheeledVehiclePawn* Vehicle) { DrivingChaosVehicle = Vehicle; }
	AWheeledVehiclePawn* GetDrivingChaosVehicle() const { return DrivingChaosVehicle.Get(); }

	void SetNearbyCasinoStation(AVidaLocaCasinoStation* Station) { NearbyCasinoStation = Station; }
	AVidaLocaCasinoStation* GetNearbyCasinoStation() const { return NearbyCasinoStation.Get(); }

	void EnterCasinoStation(AVidaLocaCasinoStation* Station) { ActiveCasinoStation = Station; }
	void ClearCasinoStation() { ActiveCasinoStation.Reset(); }
	AVidaLocaCasinoStation* GetActiveCasinoStation() const { return ActiveCasinoStation.Get(); }
	bool IsSeatedAtCasinoStation() const { return ActiveCasinoStation.IsValid(); }

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Casino")
	void ExitCasinoStation();

	bool IsDrivingAnyVehicle() const { return DrivingVehicle.IsValid() || DrivingChaosVehicle.IsValid(); }
	bool IsRemoteProxy() const { return bIsRemoteProxy; }
	const FString& GetRemotePlayerId() const { return RemotePlayerId; }

	void ConfigureAsRemoteProxy(const FString& InPlayerId, const FString& InDisplayName);
	void SetRemoteTargetState(const FVidaLocaRemotePlayer& RemoteState);
	void SpawnRemoteShotEffects(const FVidaLocaCombatShot& Shot) const;

protected:
	virtual void BeginPlay() override;

private:
	FVector RemoteTargetLocation = FVector::ZeroVector;
	float RemoteTargetYaw = 0.0f;
	bool bHasRemoteTarget = false;
	double LastFireTimeSec = -10.0;
	double LastMeleeTimeSec = -10.0;
	double DodgeCooldownEndSec = 0.0;
	double LastPveCombatApiSec = -10.0;
	double ReloadCompletesSec = 0.0;
	double NextFogRevealSec = 0.0;
	bool bIsReloading = false;
	float PendingRecoilFovKick = 0.0f;
	float PendingWeaponKickDeg = 0.0f;
	FVector BaseWeaponRelLoc = FVector(6.0f, 2.0f, -1.0f);
	FRotator BaseWeaponRelRot = FRotator(0.0f, 90.0f, 0.0f);

	TWeakObjectPtr<AVidaLocaPoiActor> NearbyPoi;
	TWeakObjectPtr<AVidaLocaSecretDiscovery> NearbySecret;
	TWeakObjectPtr<AVidaLocaVehiclePawn> DrivingVehicle;
	TWeakObjectPtr<AWheeledVehiclePawn> DrivingChaosVehicle;
	TWeakObjectPtr<AVidaLocaCasinoStation> NearbyCasinoStation;
	TWeakObjectPtr<AVidaLocaCasinoStation> ActiveCasinoStation;

	void InitArsenalDefaults();
	void ExecuteMeleeSweep(float Damage, float RangeCm, float KnockbackSpeed, float UpLift, bool bHeavyKick, const FString& MoveLabel);
	FString ResolveCurrentAnimName() const;
	AVidaLocaVehiclePawn* FindNearestEnterableVehicle(float MaxDistanceCm = 360.0f) const;
	AWheeledVehiclePawn* FindNearestChaosVehicle(float MaxDistanceCm = 380.0f) const;
	void SyncBackendWeaponByKeyword(const FString& Keyword);
};
