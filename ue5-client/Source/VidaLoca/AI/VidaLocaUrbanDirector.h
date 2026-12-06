#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaUrbanDirector.generated.h"

class AVidaLocaNpcCharacter;
class AVidaLocaVehiclePawn;

UCLASS()
class VIDALOCA_API AVidaLocaUrbanDirector : public AActor
{
	GENERATED_BODY()

public:
	AVidaLocaUrbanDirector();

	virtual void BeginPlay() override;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	TSubclassOf<AVidaLocaNpcCharacter> CivilianNpcClass;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	TSubclassOf<AVidaLocaNpcCharacter> PoliceNpcClass;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	TSubclassOf<AVidaLocaNpcCharacter> SwatNpcClass;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	TSubclassOf<AVidaLocaVehiclePawn> PoliceCruiserClass;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|AI")
	int32 MaxCivilians = 12;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|AI")
	int32 ActiveWantedLevel = 0;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void ReconcileWantedLevel(int32 NewWantedLevel);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|AI")
	void NotifyGunshot(const FVector& ShotOriginCm, AActor* InstigatorActor = nullptr);

private:
	UPROPERTY()
	TArray<TObjectPtr<AVidaLocaNpcCharacter>> CivilianPool;

	UPROPERTY()
	TArray<TObjectPtr<AVidaLocaNpcCharacter>> PolicePool;

	UPROPERTY()
	TArray<TObjectPtr<AVidaLocaVehiclePawn>> CruiserPool;

	UFUNCTION()
	void HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile);

	UFUNCTION()
	void HandleCombatShot(const FVidaLocaCombatShot& Shot);

	void PopulateInitialCivilians();
	FVector ComputePerimeterSpawnLocation(float MinRadiusCm, float MaxRadiusCm) const;
	APawn* ResolveLocalPlayerPawn() const;
};
