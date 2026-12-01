#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaCharacter.generated.h"

class USpringArmComponent;
class UCameraComponent;
class USkeletalMeshComponent;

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
	FString EquippedWeaponType = TEXT("PISTOL");

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsRemoteProxy = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsAiming = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|State")
	bool bIsSprinting = false;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void SetAiming(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Movement")
	void SetSprinting(bool bEnable);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Combat")
	void FireEquippedWeapon();

	void ConfigureAsRemoteProxy(const FString& InPlayerId, const FString& InDisplayName);
	void SetRemoteTargetState(const FVidaLocaRemotePlayer& RemoteState);

private:
	FString RemotePlayerId;
	FString RemoteDisplayName;
	FVector RemoteTargetLocation = FVector::ZeroVector;
	float RemoteTargetYaw = 0.0f;
	bool bHasRemoteTarget = false;

	FString ResolveCurrentAnimName() const;
};
