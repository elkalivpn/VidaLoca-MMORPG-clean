#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "InputActionValue.h"
#include "VidaLocaPlayerController.generated.h"

class UInputMappingContext;
class UInputAction;
class AWheeledVehiclePawn;
class AVidaLocaCharacter;

UCLASS()
class VIDALOCA_API AVidaLocaPlayerController : public APlayerController
{
	GENERATED_BODY()

public:
	bool EnterGenericChaosVehicle(AVidaLocaCharacter* Driver, AWheeledVehiclePawn* ChaosVehicle);
	bool ExitGenericChaosVehicle();

protected:
	virtual void BeginPlay() override;
	virtual void SetupInputComponent() override;
	virtual void OnPossess(APawn* InPawn) override;

private:
	UPROPERTY(Transient)
	TObjectPtr<UInputMappingContext> DefaultMappingContext;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> MoveAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> LookAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> SprintAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> AimAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> FireAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> ReloadAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> InteractAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> Weapon1Action;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> Weapon2Action;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> SirenAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> ToggleLoginAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> TogglePhoneAction;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> BackAction;

	TWeakObjectPtr<AVidaLocaCharacter> StoredOnFootCharacter;
	TWeakObjectPtr<AWheeledVehiclePawn> PossessedChaosVehicle;

	void EnsureInputAssetsCreated();
	void ApplyDefaultMappingContext() const;
	static void AddKeyMapping(UInputMappingContext* Context, UInputAction* Action, FKey Key, bool bSwizzleYXZ, bool bNegate);

	void OnMove(const FInputActionValue& Value);
	void OnMoveReleased(const FInputActionValue& Value);
	void OnLook(const FInputActionValue& Value);
	void OnSprintStarted();
	void OnSprintCompleted();
	void OnAimStarted();
	void OnAimCompleted();
	void OnFireTriggered();
	void OnReloadTriggered();
	void OnInteractTriggered();
	void OnTouchPressed(ETouchIndex::Type FingerIndex, FVector Location);
	void OnWeapon1Triggered();
	void OnWeapon2Triggered();
	void OnSirenTriggered();
	void OnToggleLoginTriggered();
	void OnTogglePhoneTriggered();
	void OnBackTriggered();
};
