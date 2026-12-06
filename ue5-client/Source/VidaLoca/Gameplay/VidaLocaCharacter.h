#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaCharacter.generated.h"

class USpringArmComponent;
class UCameraComponent;
class UNiagaraSystem;
class AVidaLocaPoiActor;
class AVidaLocaVehiclePawn;

UCLASS()
class VIDALOCA_API AVidaLocaCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	AVidaLocaCharacter();

	virtual void Tick(float DeltaSeconds) override;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Camera")
	TObjectPtr<USpringArmComponent> CameraBoom;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Camera")
	TObjectPtr<UCameraComponent> FollowCamera;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Movement")
	float WalkSpeed = 240.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Movement")
	float SprintSpeed = 580.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float DefaultArmLength = 260.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	float AimArmLength = 135.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	FVector DefaultSocketOffset = FVector(0.0f, 52.0f, 68.0f);

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Camera")
	FVector AimSocketOffset = FVector(0.0f, 64.0f, 72.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FName WeaponSocketName = TEXT("hand_r_weapon");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString EquippedWeaponName = TEXT("Glock 19 Tactica");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString EquippedWeaponType = TEXT("PISTOL");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 WeaponDamage = 24;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float WeaponCooldownSec = 0.22f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 MaxAmmo = 15;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Combat")
	int32 CurrentAmmo = 15;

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

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Input")
	void HandleMoveInput(const FVector2D& MoveAxis);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Input")
	void HandleLookInput(const FVector2D& LookAxis);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void SetAiming(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Movement")
	void SetSprinting(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void EquipGlock19();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void EquipDesertEagle();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void FireEquippedWeapon();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void ReloadEquippedWeapon();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Interaction")
	void TryInteractOrEnterVehicle();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Interaction")
	FString GetInteractionPrompt() const;

	void SetNearbyPoi(AVidaLocaPoiActor* Poi) { NearbyPoi = Poi; }
	AVidaLocaPoiActor* GetNearbyPoi() const { return NearbyPoi.Get(); }

	void SetDrivingVehicle(AVidaLocaVehiclePawn* Vehicle) { DrivingVehicle = Vehicle; }
	AVidaLocaVehiclePawn* GetDrivingVehicle() const { return DrivingVehicle.Get(); }

	bool IsRemoteProxy() const { return bIsRemoteProxy; }
	const FString& GetRemotePlayerId() const { return RemotePlayerId; }

	void ConfigureAsRemoteProxy(const FString& InPlayerId, const FString& InDisplayName);
	void SetRemoteTargetState(const FVidaLocaRemotePlayer& RemoteState);
	void SpawnRemoteShotEffects(const FVidaLocaCombatShot& Shot) const;

private:
	FVector RemoteTargetLocation = FVector::ZeroVector;
	float RemoteTargetYaw = 0.0f;
	bool bHasRemoteTarget = false;
	double LastFireTimeSec = -10.0;
	double LastPveCombatApiSec = -10.0;
	double ReloadCompletesSec = 0.0;
	bool bIsReloading = false;

	TWeakObjectPtr<AVidaLocaPoiActor> NearbyPoi;
	TWeakObjectPtr<AVidaLocaVehiclePawn> DrivingVehicle;

	FString ResolveCurrentAnimName() const;
	AVidaLocaVehiclePawn* FindNearestEnterableVehicle(float MaxDistanceCm = 320.0f) const;
	void SyncBackendWeaponByKeyword(const FString& Keyword);
};
