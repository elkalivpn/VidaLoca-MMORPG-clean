#pragma once

#include "CoreMinimal.h"
#include "WheeledVehiclePawn.h"
#include "VidaLocaVehiclePawn.generated.h"

class USpringArmComponent;
class UCameraComponent;
class AVidaLocaCharacter;

UCLASS()
class VIDALOCA_API AVidaLocaVehiclePawn : public AWheeledVehiclePawn
{
	GENERATED_BODY()

public:
	AVidaLocaVehiclePawn();

	virtual void Tick(float DeltaSeconds) override;
	virtual void NotifyHit(
		class UPrimitiveComponent* MyComp,
		AActor* Other,
		class UPrimitiveComponent* OtherComp,
		bool bSelfMoved,
		FVector HitLocation,
		FVector HitNormal,
		FVector NormalImpulse,
		const FHitResult& Hit) override;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Vehicle|Camera")
	TObjectPtr<USpringArmComponent> SpringArm;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Vehicle|Camera")
	TObjectPtr<UCameraComponent> VehicleCamera;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Vehicle")
	FString VehicleId = TEXT("veh-madrid-sports-01");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Vehicle")
	FString VehicleClass = TEXT("SPORTS");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Vehicle")
	bool bIsPoliceCruiser = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Vehicle")
	bool bSirenActive = false;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Vehicle")
	FVector ExitOffset = FVector(0.0f, -210.0f, 95.0f);

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Vehicle")
	bool bIsDrifting = false;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Vehicle")
	float SpeedKmh = 0.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Vehicle|Camera")
	float BaseVehicleFov = 75.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite, Category = "VidaLoca|Vehicle|Camera")
	float MaxVehicleFov = 92.0f;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Vehicle|Camera")
	float GetBaseVehicleFov() const { return BaseVehicleFov; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Vehicle|Camera")
	float GetMaxVehicleFov() const { return MaxVehicleFov; }

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Vehicle")
	float GetSpeedKmh() const { return SpeedKmh; }

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	void ApplyThrottleAndBrake(float AxisValue);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	void ApplySteering(float AxisValue);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	void SetHandbrake(bool bPressed);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	void AddCameraLookInput(const FVector2D& LookAxis);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	void ToggleSiren();

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	bool EnterVehicle(AVidaLocaCharacter* Driver);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Vehicle")
	bool ExitVehicle();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Vehicle")
	bool HasDriver() const { return CurrentDriver.IsValid(); }

protected:
	TWeakObjectPtr<AVidaLocaCharacter> CurrentDriver;
	float ThrottleInput = 0.0f;
	float BrakeInput = 0.0f;
	float SteeringInput = 0.0f;
	bool bHandbrakeActive = false;
	double LastCrashSfxSec = -10.0;
	double LastDriftSfxSec = -10.0;
};
